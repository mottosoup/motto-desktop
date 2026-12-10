use motto_core::{check_for_update, download_update, TorClient};

#[tokio::main]
async fn main() {
    let proxy = std::env::args()
        .nth(1)
        .unwrap_or_else(|| "socks5h://127.0.0.1:9050".into());
    let tor = TorClient::new(&proxy).expect("tor client");
    let info = check_for_update(
        &tor,
        "mottosoup/motto-desktop",
        std::env::var("MOTTO_CURRENT_VERSION")
            .as_deref()
            .unwrap_or("0.1.0"),
        "linux-x86_64",
        include_str!("../../../apps/desktop/src-tauri/release-key.pub").trim(),
    )
    .await
    .expect("update check");
    println!("{}", serde_json::to_string_pretty(&info).expect("json"));
    if std::env::args().any(|arg| arg == "--download") {
        let asset = info.asset.as_ref().expect("asset");
        let path = download_update(&tor, asset, std::path::Path::new("/tmp/motto-update-check"))
            .await
            .expect("download");
        println!("downloaded {}", path.display());
    }
}
