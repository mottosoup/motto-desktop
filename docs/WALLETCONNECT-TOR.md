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

The native client now starts a local HTTP CONNECT proxy on Linux and configures the WebKitGTK `WebsiteDataManager` to use it for `http`, `https`, `ws`, and `wss`. The proxy forwards every CONNECT to the configured Tor SOCKS5 endpoint. Localhost and Tauri internal hosts are bypassed so the app shell can load.

The native app was built and run with `MOTTO_TOR_PROXY=socks5h://127.0.0.1:9050`. The proxy observed:

```text
CONNECT pulse.walletconnect.org:443
CONNECT api.web3modal.org:443
CONNECT relay.walletconnect.org:443
CONNECT verify.walletconnect.org:443
```

The proxy had established connections to Tor on `127.0.0.1:9050`, and TLS bytes flowed in both directions. This proves the native WebView's WalletConnect relay traffic is routed through the local Tor-backed proxy rather than direct clearnet.

## Native end-to-end pairing and signature

`apps/desktop/e2e-wc-tor.mjs` is an automated WalletConnect test wallet. It:

1. waits for the native app to expose its pairing URI
2. pairs and approves the session
3. answers a `personal_sign` request
4. verifies the returned signature

The native app exposed the URI, the harness approved the session, and the native app produced a valid signature:

```json
{"approved":true,"valid":true,"signature":"0x4816bf9a3f10efd4bb39cf86e5a7f3a2139d1a999ec0b595190b7aa83bf57a2c3fba018d3afa0566732fa6de3d379fe29331c763556ca91243794465d6ce8a0d1b"}
```

At the same time, `ss` showed the Tauri process connected to the local proxy and the proxy connected to Tor on port `9050`. This is the native end-to-end proof: pairing, session approval, request delivery, signing, and response all completed while the WebView relay path was Tor-routed.

## Running the native E2E test

```bash
rm -f /tmp/motto-wc-e2e.jsonl
VITE_WALLETCONNECT_PROJECT_ID=feb8a0e30bb3716d5233f91ca58c4875 \
VITE_WALLETCONNECT_E2E=1 \
VITE_SEI_CHAIN_ID=1328 \
VITE_MOTTO_MARKET_ADDRESS=0xbf34d40781928DE9f92AcCB6171Fd1B6E04bb999 \
pnpm --filter @motto/desktop dev --host 127.0.0.1 --port 4322
```

In another terminal:

```bash
MOTTO_TOR_PROXY=socks5h://127.0.0.1:9050 ./target/debug/motto-desktop
pnpm --filter @motto/desktop e2e:wc-tor
```

The test hook is guarded by `VITE_WALLETCONNECT_E2E=1` and is not active in normal builds.

## Remaining native work

- A full wallet-side pairing and signing test through the native app is not complete.
- Windows uses WebView2 and macOS uses WKWebView; only the Linux WebKitGTK proxy path is implemented.
- The proxy is fail-closed: if the local proxy or Tor is unavailable, WebView relay connections fail. This needs a user-facing error state and an explicit test with Tor stopped.
- The proxy currently uses `MOTTO_TOR_PROXY` at startup, not the settings value edited in the UI. Restarting the app is required to change it.

## Next step

Add a wallet harness that pairs with the native app and completes a signing request through the Tor proxy, then implement equivalent WebView proxy configuration for Windows and macOS. Do not claim native Tor-only WalletConnect on those platforms until each passes.
