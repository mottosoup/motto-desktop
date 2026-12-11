# WalletConnect relay over Tor — verification

Date: 2026-12-11  
Project ID: `feb8a0e30bb3716d5233f91ca58c4875`  
Tor SOCKS5: `127.0.0.1:9050`

## Result

WalletConnect relay traffic works through Tor at the protocol level.

The hosted PWA was loaded in Chromium with all traffic forced through Tor SOCKS5. The WalletConnect modal opened, the SDK authenticated to `wss://relay.walletconnect.org`, subscribed to its pairing topic, and published the session proposal.

Observed relay frames:

```text
sent  irn_subscribe
recv  result <topic>
sent  irn_batchSubscribe
recv  result [<topic>]
sent  irn_publish
recv  true
```

The WalletConnect QR code rendered, so the session proposal was accepted by the relay.

## Tor reachability

```bash
curl --socks5-hostname 127.0.0.1:9050 https://check.torproject.org/api/ip
```

Returned:

```json
{"IsTor":true,"IP":"147.90.235.21"}
```

A WebSocket upgrade to the relay through Tor returned the expected `401 JWT is missing` without a token, proving the relay endpoint is reachable through Tor.

## Browser test

Chromium was launched with:

```text
--proxy-server=socks5://127.0.0.1:9050
```

The hosted URL `https://motto.mottosoup.com/` loaded through Tor, the WalletConnect button opened the modal, and the relay WebSocket completed the subscribe/publish exchange.

Screenshot: `/tmp/motto-hosted-wc-tor.png` in the verification run.

## Scope and caveats

This proves:

- the WalletConnect relay is reachable over Tor
- WalletConnect JWT auth, subscribe, and publish work over Tor
- the hosted PWA's WalletConnect path works when the browser is Tor-routed

This does not prove:

- that the PWA is Tor-routed by default; it is not, and normal users remain on clearnet
- that the Tauri native WebView is Tor-routed; it currently has no WebView proxy configuration
- that the external wallet app is Tor-routed; the wallet provider still sees its own network metadata
- that a complete mobile wallet pairing and purchase works over Tor; that requires a wallet-side test

## Native status

The native client's Sei and Arweave calls already use the Tauri `TorClient`. WalletConnect runs inside the WebView and is not covered by that transport.

WebKitGTK exposes `NetworkProxySettings`, and a CONNECT request from a WebKit test reached a local Tor HTTP proxy. The native app does not configure that proxy yet, and Tauri does not expose it through the current builder. Native WalletConnect over Tor remains an implementation task.

## Next step

Configure the Tauri WebView to use a local Tor HTTP CONNECT proxy, then repeat the hosted WalletConnect test inside the native app on Linux, Windows, and macOS. Do not claim native Tor-only WalletConnect until that passes.
