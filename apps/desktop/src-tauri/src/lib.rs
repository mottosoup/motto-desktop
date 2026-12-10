use base64::{engine::general_purpose::STANDARD, Engine};
use motto_core::{SeiRpc, TorClient, UpdateAsset, UpdateInfo};
use serde::Serialize;
use serde_json::Value;

const RELEASE_KEY: &str = include_str!("../release-key.pub");

#[derive(Serialize)]
struct ChainStatus {
    chain_id: String,
    block_number: String,
}

#[derive(Serialize)]
struct AgentStatus {
    configured: bool,
    address: Option<String>,
    updated_at: Option<u64>,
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
async fn arweave_get(proxy: String, gateway: String, tx_id: String) -> Result<String, String> {
    let tor = TorClient::new(&proxy).map_err(|error| error.to_string())?;
    let url = format!("{}/{}", gateway.trim_end_matches('/'), tx_id);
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
        .invoke_handler(tauri::generate_handler![
            tor_status,
            chain_status,
            arweave_get,
            arweave_get_base64,
            arweave_post,
            sei_rpc,
            agent_status,
            check_update,
            download_release
        ])
        .run(tauri::generate_context!())
        .expect("error while running Motto");
}
