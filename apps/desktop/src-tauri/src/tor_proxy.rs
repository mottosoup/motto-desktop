use std::net::SocketAddr;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};

fn tor_address(value: &str) -> Result<SocketAddr, String> {
    let raw = value
        .strip_prefix("socks5h://")
        .or_else(|| value.strip_prefix("socks5://"))
        .unwrap_or(value);
    let (host, port) = raw.rsplit_once(':').ok_or("Tor proxy must be host:port")?;
    let port = port.parse::<u16>().map_err(|_| "invalid Tor proxy port")?;
    if host == "localhost" {
        return Ok(SocketAddr::from(([127, 0, 0, 1], port)));
    }
    let ip = host
        .parse()
        .map_err(|_| "Tor proxy host must be an IP address")?;
    Ok(SocketAddr::new(ip, port))
}

async fn read_header(stream: &mut TcpStream) -> Result<Vec<u8>, String> {
    let mut header = Vec::with_capacity(1024);
    let mut byte = [0u8; 1];
    while header.len() < 8192 {
        let read = stream
            .read(&mut byte)
            .await
            .map_err(|error| error.to_string())?;
        if read == 0 {
            break;
        }
        header.push(byte[0]);
        if header.ends_with(b"\r\n\r\n") {
            return Ok(header);
        }
    }
    Err("invalid proxy request".into())
}

async fn socks5_connect(stream: &mut TcpStream, host: &str, port: u16) -> Result<(), String> {
    stream
        .write_all(&[0x05, 0x01, 0x00])
        .await
        .map_err(|error| error.to_string())?;
    let mut greeting = [0u8; 2];
    stream
        .read_exact(&mut greeting)
        .await
        .map_err(|error| error.to_string())?;
    if greeting != [0x05, 0x00] {
        return Err("Tor SOCKS5 rejected authentication".into());
    }

    let host_bytes = host.as_bytes();
    if host_bytes.len() > 255 {
        return Err("proxy target host is too long".into());
    }
    let mut request = vec![0x05, 0x01, 0x00, 0x03, host_bytes.len() as u8];
    request.extend_from_slice(host_bytes);
    request.extend_from_slice(&port.to_be_bytes());
    stream
        .write_all(&request)
        .await
        .map_err(|error| error.to_string())?;

    let mut reply = [0u8; 4];
    stream
        .read_exact(&mut reply)
        .await
        .map_err(|error| error.to_string())?;
    if reply[0] != 0x05 || reply[1] != 0x00 {
        return Err(format!("Tor SOCKS5 connect failed: {}", reply[1]));
    }
    let address_len = match reply[3] {
        0x01 => 4,
        0x03 => {
            let mut length = [0u8; 1];
            stream
                .read_exact(&mut length)
                .await
                .map_err(|error| error.to_string())?;
            length[0] as usize
        }
        0x04 => 16,
        _ => return Err("Tor SOCKS5 returned an invalid address type".into()),
    };
    let mut address = vec![0u8; address_len + 2];
    stream
        .read_exact(&mut address)
        .await
        .map_err(|error| error.to_string())?;
    Ok(())
}

async fn pipe(
    mut reader: tokio::net::tcp::OwnedReadHalf,
    mut writer: tokio::net::tcp::OwnedWriteHalf,
) {
    let mut buffer = vec![0u8; 65536];
    loop {
        match reader.read(&mut buffer).await {
            Ok(0) | Err(_) => break,
            Ok(read) => {
                if writer.write_all(&buffer[..read]).await.is_err() {
                    break;
                }
            }
        }
    }
    let _ = writer.shutdown().await;
}

async fn handle(mut client: TcpStream, tor: SocketAddr) {
    let header = match read_header(&mut client).await {
        Ok(header) => header,
        Err(_) => return,
    };
    let request = String::from_utf8_lossy(&header);
    let first = request.lines().next().unwrap_or_default();
    let mut parts = first.split_whitespace();
    let method = parts.next().unwrap_or_default();
    let target = parts.next().unwrap_or_default();
    if method != "CONNECT" {
        let _ = client
            .write_all(b"HTTP/1.1 405 Method Not Allowed\r\n\r\n")
            .await;
        return;
    }
    let (host, port) = match target.rsplit_once(':') {
        Some((host, port)) => match port.parse::<u16>() {
            Ok(port) => (host.trim_matches(['[', ']']), port),
            Err(_) => return,
        },
        None => return,
    };

    let mut tor_stream = match TcpStream::connect(tor).await {
        Ok(stream) => stream,
        Err(_) => {
            let _ = client.write_all(b"HTTP/1.1 502 Bad Gateway\r\n\r\n").await;
            return;
        }
    };
    if socks5_connect(&mut tor_stream, host, port).await.is_err() {
        let _ = client.write_all(b"HTTP/1.1 502 Bad Gateway\r\n\r\n").await;
        return;
    }
    if client
        .write_all(b"HTTP/1.1 200 Connection Established\r\n\r\n")
        .await
        .is_err()
    {
        return;
    }
    let (client_read, client_write) = client.into_split();
    let (tor_read, tor_write) = tor_stream.into_split();
    tokio::join!(pipe(client_read, tor_write), pipe(tor_read, client_write),);
}

pub async fn start(tor_proxy: &str) -> Result<u16, String> {
    let tor = tor_address(tor_proxy)?;
    let listener = TcpListener::bind(("127.0.0.1", 0))
        .await
        .map_err(|error| format!("failed to start Tor proxy: {error}"))?;
    let port = listener
        .local_addr()
        .map_err(|error| error.to_string())?
        .port();
    tauri::async_runtime::spawn(async move {
        loop {
            match listener.accept().await {
                Ok((client, _)) => {
                    tauri::async_runtime::spawn(handle(client, tor));
                }
                Err(_) => break,
            }
        }
    });
    Ok(port)
}
