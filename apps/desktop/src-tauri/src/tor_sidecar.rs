use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager};

pub const SOCKS_PORT: u16 = 19050;

pub struct TorSidecar {
    child: Mutex<Option<Child>>,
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

        let log = data_dir.join("tor.log");
        let config = data_dir.join("torrc");
        let geoip = tor_dir.join("geoip");
        let geoip6 = tor_dir.join("geoip6");
        let binary = tor_dir.join("tor");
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
                 Log notice file {}\n\
                 RunAsDaemon 0\n\
                 AvoidDiskWrites 1\n",
                quote(&data_dir),
                quote(&geoip),
                quote(&geoip6),
                log.display()
            ),
        )
        .map_err(|error| error.to_string())?;
        let _ = std::fs::remove_file(&log);

        let mut command = Command::new(&binary);
        command
            .arg("-f")
            .arg(&config)
            .env("LD_LIBRARY_PATH", &tor_dir)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        #[cfg(unix)]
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
        let mut child = command
            .spawn()
            .map_err(|error| format!("could not start bundled Tor: {error}"))?;

        let deadline = Instant::now() + Duration::from_secs(120);
        loop {
            if let Some(status) = child.try_wait().map_err(|error| error.to_string())? {
                let detail = std::fs::read_to_string(&log).unwrap_or_default();
                return Err(format!(
                    "bundled Tor exited with {status}: {}",
                    tail(&detail)
                ));
            }
            if let Ok(text) = std::fs::read_to_string(&log) {
                if text.contains("Bootstrapped 100%") {
                    return Ok(Self {
                        child: Mutex::new(Some(child)),
                    });
                }
            }
            if Instant::now() >= deadline {
                let _ = child.kill();
                let _ = child.wait();
                let detail = std::fs::read_to_string(&log).unwrap_or_default();
                return Err(format!("bundled Tor did not bootstrap: {}", tail(&detail)));
            }
            std::thread::sleep(Duration::from_millis(250));
        }
    }
}

impl Drop for TorSidecar {
    fn drop(&mut self) {
        if let Ok(mut guard) = self.child.lock() {
            if let Some(mut child) = guard.take() {
                let _ = child.kill();
                let _ = child.wait();
            }
        }
    }
}

fn tor_dir(app: &AppHandle) -> PathBuf {
    let bundled = app
        .path()
        .resource_dir()
        .map(|directory| directory.join("resources").join("tor"));
    if let Ok(directory) = bundled {
        if directory.join("tor").exists() {
            return directory;
        }
    }
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("resources")
        .join("tor")
}

fn quote(path: &Path) -> String {
    format!("\"{}\"", path.display())
}

fn tail(text: &str) -> String {
    text.lines()
        .rev()
        .take(8)
        .collect::<Vec<_>>()
        .into_iter()
        .rev()
        .collect::<Vec<_>>()
        .join(" | ")
}
