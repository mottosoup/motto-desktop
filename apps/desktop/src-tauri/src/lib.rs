use base64::{engine::general_purpose::STANDARD, Engine};
use motto_core::{SeiRpc, TorClient, UpdateAsset, UpdateInfo};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use tauri::{AppHandle, Manager, State};
mod tor_proxy;
mod tor_sidecar;

const RELEASE_KEY: &str = include_str!("../release-key.pub");

#[derive(Serialize)]
struct ChainStatus {
    chain_id: String,
    block_number: String,
}

#[derive(Serialize)]
struct UsdPrices {
    ar: f64,
    sei: f64,
}

#[derive(Default)]
struct AgentProcess(Mutex<Option<Child>>);

#[derive(Deserialize)]
struct AgentLaunch {
    binary: String,
    proxy: String,
    rpc_url: String,
    contract: String,
    private_key: String,
    descriptor_tx: Option<String>,
    arweave_jwk_file: Option<String>,
}

#[derive(Serialize)]
struct AgentProcessStatus {
    running: bool,
}

#[derive(Serialize)]
struct AgentStatus {
    configured: bool,
    address: Option<String>,
    updated_at: Option<u64>,
}

#[tauri::command]
fn wc_test_event(kind: String, value: String) -> Result<(), String> {
    use std::io::Write;
    let line = serde_json::json!({ "kind": kind, "value": value }).to_string();
    let mut file = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open("/tmp/motto-wc-e2e.jsonl")
        .map_err(|error| error.to_string())?;
    writeln!(file, "{line}").map_err(|error| error.to_string())
}

#[tauri::command]
async fn tor_status(proxy: String) -> Result<motto_core::TorStatus, String> {
    let tor = TorClient::new(&proxy).map_err(|error| error.to_string())?;
    tor.status().await.map_err(|error| error.to_string())
}

#[tauri::command]
async fn chain_status(proxy: String, rpc_url: String) -> Result<ChainStatus, String> {
    let tor = TorClient::new(&proxy).map_err(|error| error.to_string())?;
    let rpc = SeiRpc::new(&rpc_url, tor);
    Ok(ChainStatus {
        chain_id: rpc.chain_id().await.map_err(|error| error.to_string())?,
        block_number: rpc
            .block_number()
            .await
            .map_err(|error| error.to_string())?,
    })
}

#[tauri::command]
async fn remote_image(proxy: String, url: String) -> Result<String, String> {
    if !url.starts_with("https://picsum.photos/seed/") {
        return Err("Unsupported image URL".to_string());
    }
    let tor = TorClient::new(&proxy).map_err(|error| error.to_string())?;
    let bytes = tor
        .get_bytes(&url, 8 * 1024 * 1024)
        .await
        .map_err(|error| error.to_string())?;
    Ok(format!("data:image/jpeg;base64,{}", STANDARD.encode(bytes)))
}

#[tauri::command]
async fn arweave_get(proxy: String, gateway: String, tx_id: String) -> Result<String, String> {
    let tor = TorClient::new(&proxy).map_err(|error| error.to_string())?;
    let url = format!("{}/{}", gateway.trim_end_matches('/'), tx_id);
    tor.get_text(&url).await.map_err(|error| error.to_string())
}

#[tauri::command]
async fn arweave_anchor(proxy: String, gateway: String) -> Result<String, String> {
    let tor = TorClient::new(&proxy).map_err(|error| error.to_string())?;
    let url = format!("{}/tx_anchor", gateway.trim_end_matches('/'));
    tor.get_text(&url).await.map_err(|error| error.to_string())
}

#[tauri::command]
async fn arweave_price(proxy: String, gateway: String, bytes: usize) -> Result<String, String> {
    let tor = TorClient::new(&proxy).map_err(|error| error.to_string())?;
    let url = format!("{}/price/{}", gateway.trim_end_matches('/'), bytes);
    tor.get_text(&url).await.map_err(|error| error.to_string())
}

#[tauri::command]
fn save_wallet_backup(contents: String, filename: String) -> Result<String, String> {
    let directory = dirs::download_dir().unwrap_or_else(std::env::temp_dir);
    let filename = std::path::Path::new(&filename)
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("motto-wallet.json");
    let path = directory.join(filename);
    std::fs::write(&path, contents).map_err(|error| error.to_string())?;
    Ok(path.display().to_string())
}

#[tauri::command]
async fn usd_prices(proxy: String) -> Result<UsdPrices, String> {
    let tor = TorClient::new(&proxy).map_err(|error| error.to_string())?;
    let text = tor
        .get_text("https://api.coingecko.com/api/v3/simple/price?ids=arweave,sei-network&vs_currencies=usd")
        .await
        .map_err(|error| error.to_string())?;
    let value: Value = serde_json::from_str(&text).map_err(|error| error.to_string())?;
    let ar = value
        .get("arweave")
        .and_then(|entry| entry.get("usd"))
        .and_then(Value::as_f64)
        .ok_or_else(|| "AR price missing".to_string())?;
    let sei = value
        .get("sei-network")
        .and_then(|entry| entry.get("usd"))
        .and_then(Value::as_f64)
        .ok_or_else(|| "SEI price missing".to_string())?;
    Ok(UsdPrices { ar, sei })
}

#[tauri::command]
async fn arweave_balance(
    proxy: String,
    gateway: String,
    address: String,
) -> Result<String, String> {
    let tor = TorClient::new(&proxy).map_err(|error| error.to_string())?;
    let url = format!(
        "{}/wallet/{}/balance",
        gateway.trim_end_matches('/'),
        address
    );
    tor.get_text(&url).await.map_err(|error| error.to_string())
}

#[tauri::command]
async fn arweave_get_base64(
    proxy: String,
    gateway: String,
    tx_id: String,
) -> Result<String, String> {
    let tor = TorClient::new(&proxy).map_err(|error| error.to_string())?;
    let url = format!("{}/{}", gateway.trim_end_matches('/'), tx_id);
    let bytes = tor
        .get_bytes(&url, 64 * 1024 * 1024)
        .await
        .map_err(|error| error.to_string())?;
    Ok(STANDARD.encode(bytes))
}

#[tauri::command]
fn agent_status() -> Result<AgentStatus, String> {
    let path = dirs::home_dir()
        .ok_or_else(|| "home directory unavailable".to_string())?
        .join(".motto")
        .join("agent-descriptor.json");
    let raw = match std::fs::read_to_string(&path) {
        Ok(raw) => raw,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            return Ok(AgentStatus {
                configured: false,
                address: None,
                updated_at: None,
            });
        }
        Err(error) => return Err(error.to_string()),
    };
    let value: Value = serde_json::from_str(&raw).map_err(|error| error.to_string())?;
    Ok(AgentStatus {
        configured: true,
        address: value
            .get("address")
            .and_then(Value::as_str)
            .map(str::to_owned),
        updated_at: value.get("updatedAt").and_then(Value::as_u64),
    })
}

#[tauri::command]
fn agent_process_status(state: State<AgentProcess>) -> AgentProcessStatus {
    AgentProcessStatus {
        running: state.0.lock().map(|child| child.is_some()).unwrap_or(false),
    }
}

#[tauri::command]
fn start_agent(
    app: AppHandle,
    state: State<AgentProcess>,
    launch: AgentLaunch,
) -> Result<(), String> {
    let mut slot = state.0.lock().map_err(|error| error.to_string())?;
    if slot.is_some() {
        return Err("agent service already running".into());
    }
    let binary = if launch.binary == "bundled" {
        let resource = app
            .path()
            .resource_dir()
            .map_err(|error| error.to_string())?
            .join("motto-agent");
        if resource.exists() {
            resource
        } else {
            std::path::PathBuf::from("motto-agent")
        }
    } else {
        std::path::PathBuf::from(&launch.binary)
    };
    let mut command = Command::new(binary);
    command
        .env("SEI_RPC_URL", &launch.rpc_url)
        .env("MOTTO_MARKET_ADDRESS", &launch.contract)
        .env("AGENT_PRIVATE_KEY", &launch.private_key)
        .env("MOTTO_TOR_PROXY", &launch.proxy)
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    if let Some(value) = &launch.descriptor_tx {
        command.env("AGENT_DESCRIPTOR_TX", value);
    }
    if let Some(value) = &launch.arweave_jwk_file {
        command.env("AGENT_ARWEAVE_JWK_FILE", value);
    }
    let child = command.spawn().map_err(|error| error.to_string())?;
    *slot = Some(child);
    Ok(())
}

#[tauri::command]
fn stop_agent(state: State<AgentProcess>) -> Result<(), String> {
    let mut slot = state.0.lock().map_err(|error| error.to_string())?;
    if let Some(mut child) = slot.take() {
        child.kill().map_err(|error| error.to_string())?;
    }
    Ok(())
}

#[tauri::command]
async fn arweave_post(proxy: String, gateway: String, body: String) -> Result<String, String> {
    let tor = TorClient::new(&proxy).map_err(|error| error.to_string())?;
    let url = format!("{}/tx", gateway.trim_end_matches('/'));
    tor.post_json(&url, &body)
        .await
        .map_err(|error| error.to_string())
}

#[tauri::command]
async fn sei_rpc(
    proxy: String,
    rpc_url: String,
    method: String,
    params: Value,
) -> Result<Value, String> {
    let tor = TorClient::new(&proxy).map_err(|error| error.to_string())?;
    let rpc = SeiRpc::new(&rpc_url, tor);
    rpc.call(&method, params)
        .await
        .map_err(|error| error.to_string())
}

#[tauri::command]
async fn check_update(proxy: String) -> Result<UpdateInfo, String> {
    let tor = TorClient::new(&proxy).map_err(|error| error.to_string())?;
    motto_core::check_for_update(
        &tor,
        "mottosoup/motto-desktop",
        env!("CARGO_PKG_VERSION"),
        platform(),
        RELEASE_KEY.trim(),
    )
    .await
    .map_err(|error| error.to_string())
}

#[tauri::command]
async fn download_release(proxy: String, asset: UpdateAsset) -> Result<String, String> {
    let tor = TorClient::new(&proxy).map_err(|error| error.to_string())?;
    let directory = dirs::download_dir()
        .unwrap_or_else(std::env::temp_dir)
        .join("motto-updates");
    motto_core::download_update(&tor, &asset, &directory)
        .await
        .map(|path| path.display().to_string())
        .map_err(|error| error.to_string())
}

fn platform() -> &'static str {
    match (std::env::consts::OS, std::env::consts::ARCH) {
        ("linux", "x86_64") => "linux-x86_64",
        ("linux", "aarch64") => "linux-aarch64",
        ("macos", "x86_64") => "macos-x86_64",
        ("macos", "aarch64") => "macos-aarch64",
        ("windows", "x86_64") => "windows-x86_64",
        _ => "unsupported",
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(AgentProcess::default())
        .setup(|app| {
            #[cfg(target_os = "linux")]
            {
                let sidecar = tor_sidecar::TorSidecar::start(app.handle())?;
                app.manage(sidecar);
                let tor_proxy = format!("socks5h://127.0.0.1:{}", tor_sidecar::SOCKS_PORT);
                let port = tauri::async_runtime::block_on(tor_proxy::start(&tor_proxy))?;
                let proxy_url = format!("http://127.0.0.1:{port}");
                let window = app
                    .get_webview_window("main")
                    .ok_or("main window missing")?;
                let proxy_for_webview = proxy_url.clone();
                window.with_webview(move |webview| {
                    use webkit2gtk::{
                        NetworkProxyMode, NetworkProxySettings, WebViewExt, WebsiteDataManagerExt,
                    };
                    let manager = webview
                        .inner()
                        .website_data_manager()
                        .expect("webview data manager");
                    let mut settings = NetworkProxySettings::new(
                        Some(&proxy_for_webview),
                        &[
                            "localhost",
                            "127.0.0.1",
                            "::1",
                            "tauri.localhost",
                            "ipc.localhost",
                        ],
                    );
                    for scheme in ["http", "https", "ws", "wss"] {
                        settings.add_proxy_for_scheme(scheme, &proxy_for_webview);
                    }
                    manager
                        .set_network_proxy_settings(NetworkProxyMode::Custom, Some(&mut settings));
                })?;
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            wc_test_event,
            tor_status,
            chain_status,
            arweave_get,
            arweave_anchor,
            arweave_price,
            save_wallet_backup,
            arweave_balance,
            usd_prices,
            arweave_get_base64,
            remote_image,
            arweave_post,
            sei_rpc,
            agent_status,
            agent_process_status,
            start_agent,
            stop_agent,
            check_update,
            download_release
        ])
        .run(tauri::generate_context!())
        .expect("error while running Motto");
}
