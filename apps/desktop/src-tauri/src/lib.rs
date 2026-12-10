use motto_core::{SeiRpc, TorClient};
use serde::Serialize;

#[derive(Serialize)]
struct ChainStatus {
    chain_id: String,
    block_number: String,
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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            tor_status,
            chain_status,
            arweave_get
        ])
        .run(tauri::generate_context!())
        .expect("error while running Motto");
}
