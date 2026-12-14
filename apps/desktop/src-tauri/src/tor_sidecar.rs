use std::collections::VecDeque;
use std::io::{BufRead, BufReader, Read};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager};

pub const SOCKS_PORT: u16 = 19050;
const OUTPUT_LINES: usize = 200;
const BOOTSTRAP_TIMEOUT: Duration = Duration::from_secs(120);

pub struct TorSidecar {
    child: Mutex<Option<Child>>,
    #[cfg(windows)]
    job: Mutex<Option<usize>>,
}

impl TorSidecar {
    pub fn start(app: &AppHandle) -> Result<Self, String> {
        let tor_dir = tor_dir(app);
        let data_dir = app
            .path()
            .app_data_dir()
            .map_err(|error| error.to_string())?
            .join("tor");
        std::fs::create_dir_all(&data_dir).map_err(|error| error.to_string())?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(&data_dir, std::fs::Permissions::from_mode(0o700))
                .map_err(|error| error.to_string())?;
        }

        let config = data_dir.join("torrc");
        let geoip = tor_dir.join("geoip");
        let geoip6 = tor_dir.join("geoip6");
        let binary = tor_dir.join(binary_name());
        if !binary.exists() {
            return Err(format!(
                "bundled Tor binary missing at {}",
                binary.display()
            ));
        }
        if !geoip.exists() || !geoip6.exists() {
            return Err(format!(
                "bundled Tor GeoIP files missing in {}",
                tor_dir.display()
            ));
        }

        std::fs::write(
            &config,
            format!(
                "SocksPort 127.0.0.1:{SOCKS_PORT}\n\
                 DataDirectory {}\n\
                 GeoIPFile {}\n\
                 GeoIPv6File {}\n\
                 Log notice stdout\n\
                 RunAsDaemon 0\n\
                 AvoidDiskWrites 1\n",
                quoted(&data_dir),
                quoted(&geoip),
                quoted(&geoip6)
            ),
        )
        .map_err(|error| error.to_string())?;

        #[cfg(windows)]
        let job = windows_job::create()?;

        let mut command = Command::new(&binary);
        command
            .arg("-f")
            .arg(&config)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        #[cfg(target_os = "linux")]
        command.env("LD_LIBRARY_PATH", &tor_dir);
        #[cfg(target_os = "macos")]
        command.env("DYLD_LIBRARY_PATH", &tor_dir);
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            command.creation_flags(0x08000000);
        }
        #[cfg(target_os = "linux")]
        {
            use std::os::unix::process::CommandExt;
            unsafe {
                command.pre_exec(|| {
                    if libc::prctl(libc::PR_SET_PDEATHSIG, libc::SIGTERM) == -1 {
                        return Err(std::io::Error::last_os_error());
                    }
                    Ok(())
                });
            }
        }

        let mut child = match command.spawn() {
            Ok(child) => child,
            Err(error) => {
                #[cfg(windows)]
                windows_job::close(job);
                return Err(format!("could not start bundled Tor: {error}"));
            }
        };
        #[cfg(windows)]
        if let Err(error) = windows_job::assign(job, child.id()) {
            let _ = child.kill();
            let _ = child.wait();
            windows_job::close(job);
            return Err(error);
        }
        #[cfg(target_os = "macos")]
        macos_signal::install(child.id());

        let output = Arc::new(Mutex::new(VecDeque::new()));
        if let Some(stdout) = child.stdout.take() {
            capture(stdout, output.clone());
        }
        if let Some(stderr) = child.stderr.take() {
            capture(stderr, output.clone());
        }

        let deadline = Instant::now() + BOOTSTRAP_TIMEOUT;
        loop {
            if let Some(status) = child.try_wait().map_err(|error| error.to_string())? {
                #[cfg(windows)]
                windows_job::close(job);
                return Err(format!(
                    "bundled Tor exited with {status}: {}",
                    tail(&output)
                ));
            }
            if bootstrapped(&output) {
                return Ok(Self {
                    child: Mutex::new(Some(child)),
                    #[cfg(windows)]
                    job: Mutex::new(Some(job)),
                });
            }
            if Instant::now() >= deadline {
                let _ = child.kill();
                let _ = child.wait();
                #[cfg(windows)]
                windows_job::close(job);
                return Err(format!("bundled Tor did not bootstrap: {}", tail(&output)));
            }
            std::thread::sleep(Duration::from_millis(250));
        }
    }
}

impl Drop for TorSidecar {
    fn drop(&mut self) {
        #[cfg(target_os = "macos")]
        macos_signal::clear();
        if let Ok(mut guard) = self.child.lock() {
            if let Some(mut child) = guard.take() {
                let _ = child.kill();
                let _ = child.wait();
            }
        }
        #[cfg(windows)]
        if let Ok(mut guard) = self.job.lock() {
            if let Some(job) = guard.take() {
                windows_job::close(job);
            }
        }
    }
}

fn capture(reader: impl Read + Send + 'static, output: Arc<Mutex<VecDeque<String>>>) {
    std::thread::spawn(move || {
        for line in BufReader::new(reader).lines().map_while(Result::ok) {
            if let Ok(mut lines) = output.lock() {
                if lines.len() >= OUTPUT_LINES {
                    lines.pop_front();
                }
                lines.push_back(line);
            }
        }
    });
}

fn bootstrapped(output: &Arc<Mutex<VecDeque<String>>>) -> bool {
    output
        .lock()
        .map(|lines| lines.iter().any(|line| line.contains("Bootstrapped 100%")))
        .unwrap_or(false)
}

fn tail(output: &Arc<Mutex<VecDeque<String>>>) -> String {
    output
        .lock()
        .map(|lines| {
            lines
                .iter()
                .rev()
                .take(8)
                .rev()
                .cloned()
                .collect::<Vec<_>>()
                .join(" | ")
        })
        .unwrap_or_default()
}

fn binary_name() -> &'static str {
    if cfg!(windows) {
        "tor.exe"
    } else {
        "tor"
    }
}

fn tor_dir(app: &AppHandle) -> PathBuf {
    let bundled = app
        .path()
        .resource_dir()
        .map(|directory| directory.join("resources").join("tor"));
    if let Ok(directory) = bundled {
        if directory.join(binary_name()).exists() {
            return directory;
        }
    }
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("resources")
        .join("tor")
}

fn quoted(path: &Path) -> String {
    format!("\"{}\"", path.display().to_string().replace('\\', "/"))
}

#[cfg(target_os = "macos")]
mod macos_signal {
    use std::sync::atomic::{AtomicI32, Ordering};

    static TOR_PID: AtomicI32 = AtomicI32::new(0);

    extern "C" fn handle(signal: libc::c_int) {
        let pid = TOR_PID.load(Ordering::SeqCst);
        if pid > 0 {
            unsafe {
                libc::kill(pid, libc::SIGTERM);
            }
        }
        unsafe {
            libc::_exit(128 + signal);
        }
    }

    pub fn install(pid: u32) {
        TOR_PID.store(pid as i32, Ordering::SeqCst);
        unsafe {
            libc::signal(libc::SIGTERM, handle as libc::sighandler_t);
            libc::signal(libc::SIGINT, handle as libc::sighandler_t);
        }
    }

    pub fn clear() {
        TOR_PID.store(0, Ordering::SeqCst);
    }
}

#[cfg(windows)]
mod windows_job {
    use std::ffi::c_void;
    use std::mem::{size_of, zeroed};
    use windows_sys::Win32::Foundation::{CloseHandle, HANDLE};
    use windows_sys::Win32::System::JobObjects::{
        AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
        SetInformationJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
        JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
    };
    use windows_sys::Win32::System::Threading::{
        OpenProcess, PROCESS_SET_QUOTA, PROCESS_TERMINATE,
    };

    pub fn create() -> Result<usize, String> {
        unsafe {
            let job = CreateJobObjectW(std::ptr::null(), std::ptr::null());
            if job.is_null() {
                return Err(format!(
                    "could not create Tor job object: {}",
                    std::io::Error::last_os_error()
                ));
            }
            let mut limits: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = zeroed();
            limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            let configured = SetInformationJobObject(
                job,
                JobObjectExtendedLimitInformation,
                &limits as *const _ as *const c_void,
                size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
            );
            if configured == 0 {
                CloseHandle(job);
                return Err(format!(
                    "could not configure Tor job object: {}",
                    std::io::Error::last_os_error()
                ));
            }
            Ok(job as usize)
        }
    }

    pub fn assign(job: usize, pid: u32) -> Result<(), String> {
        unsafe {
            let process = OpenProcess(PROCESS_SET_QUOTA | PROCESS_TERMINATE, 0, pid);
            if process.is_null() {
                return Err(format!(
                    "could not open Tor process: {}",
                    std::io::Error::last_os_error()
                ));
            }
            let assigned = AssignProcessToJobObject(job as HANDLE, process);
            CloseHandle(process);
            if assigned == 0 {
                return Err(format!(
                    "could not attach Tor to job object: {}",
                    std::io::Error::last_os_error()
                ));
            }
            Ok(())
        }
    }

    pub fn close(job: usize) {
        unsafe {
            CloseHandle(job as HANDLE);
        }
    }
}
