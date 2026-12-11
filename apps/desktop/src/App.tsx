import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { WalletButton } from "./WalletButton.js";
import { NativeChapter } from "./NativeChapter.js";
import { Publisher } from "./Publisher.js";
import { WalletE2E } from "./WalletE2E.js";
import { loadSettings, saveSettings, type DesktopSettings } from "./settings.js";
import { loadLibrary } from "./library.js";
import type { Hex } from "viem";

type Tab = "reader" | "publisher" | "agent" | "library";
type TorStatus = { IsTor: boolean; IP: string };
type ChainStatus = { chain_id: string; block_number: string };
type UpdateAsset = { url: string; sha256: string; size: number };
type AgentStatus = { configured: boolean; address: string | null; updated_at: number | null };
type AgentProcessStatus = { running: boolean };
type UpdateInfo = {
  available: boolean;
  current_version: string;
  version: string;
  min_supported: string;
  notes: string;
  release_url: string;
  asset: UpdateAsset | null;
};

export function App() {
  const [tab, setTab] = useState<Tab>("reader");
  const [settings, setSettings] = useState<DesktopSettings>(loadSettings);
  const [tor, setTor] = useState<TorStatus | null>(null);
  const [chain, setChain] = useState<ChainStatus | null>(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [agentStatus, setAgentStatus] = useState<AgentStatus | null>(null);
  const [agentProcess, setAgentProcess] = useState<AgentProcessStatus | null>(null);
  const [agentBinary, setAgentBinary] = useState("bundled");
  const [agentKey, setAgentKey] = useState("");
  const [agentDescriptorTx, setAgentDescriptorTx] = useState("");
  const [agentJwkFile, setAgentJwkFile] = useState("");
  const [txId, setTxId] = useState("");
  const [result, setResult] = useState("");
  const [chapterInput, setChapterInput] = useState("");
  const [openChapter, setOpenChapter] = useState<Hex | null>(null);
  const [library, setLibrary] = useState(loadLibrary);
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [updateStatus, setUpdateStatus] = useState("");
  const [updateError, setUpdateError] = useState("");
  const [downloaded, setDownloaded] = useState("");

  async function refreshAgentStatus() {
    try {
      setAgentStatus(await invoke<AgentStatus>("agent_status"));
      setAgentProcess(await invoke<AgentProcessStatus>("agent_process_status"));
    } catch {
      setAgentStatus({ configured: false, address: null, updated_at: null });
    }
  }

  async function startAgent() {
    if (!agentKey) return setError("Agent private key required.");
    try {
      await invoke("start_agent", {
        launch: {
          binary: agentBinary,
          proxy: settings.proxy,
          rpc_url: settings.rpcUrl,
          contract: settings.contract,
          private_key: agentKey,
          descriptor_tx: agentDescriptorTx || null,
          arweave_jwk_file: agentJwkFile || null,
        },
      });
      setAgentKey("");
      await refreshAgentStatus();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  async function stopAgent() {
    try {
      await invoke("stop_agent");
      setAgentProcess({ running: false });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  useEffect(() => {
    void refreshAgentStatus();
  }, []);

  function update(key: keyof DesktopSettings, value: string) {
    const next = { ...settings, [key]: value };
    setSettings(next);
    saveSettings(next);
  }

  async function checkTor() {
    setError("");
    setStatus("Checking Tor…");
    try {
      const value = await invoke<TorStatus>("tor_status", { proxy: settings.proxy });
      setTor(value);
      setStatus(value.IsTor ? "Tor exit confirmed" : "Proxy reachable, but not a Tor exit");
    } catch (cause) {
      setTor(null);
      setStatus("");
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  async function checkChain() {
    setError("");
    setStatus("Checking Sei…");
    try {
      const value = await invoke<ChainStatus>("chain_status", {
        proxy: settings.proxy,
        rpcUrl: settings.rpcUrl,
      });
      setChain(value);
      setStatus("Sei reachable through Tor");
    } catch (cause) {
      setChain(null);
      setStatus("");
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  async function checkUpdate() {
    setUpdateError("");
    setDownloaded("");
    setUpdateStatus("Checking signed GitHub release through Tor…");
    try {
      const value = await invoke<UpdateInfo>("check_update", { proxy: settings.proxy });
      setUpdateInfo(value);
      setUpdateStatus(
        value.available
          ? `Version ${value.version} is available.`
          : `You are current on ${value.current_version}.`,
      );
    } catch (cause) {
      setUpdateInfo(null);
      setUpdateStatus("");
      setUpdateError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  async function downloadUpdate() {
    if (!updateInfo?.asset) return;
    setUpdateError("");
    setDownloaded("");
    setUpdateStatus("Downloading and verifying through Tor…");
    try {
      const path = await invoke<string>("download_release", {
        proxy: settings.proxy,
        asset: updateInfo.asset,
      });
      setDownloaded(path);
      setUpdateStatus("Download verified. Install it yourself when ready.");
    } catch (cause) {
      setUpdateStatus("");
      setUpdateError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  async function fetchArweave() {
    setError("");
    setResult("");
    setStatus("Fetching Arweave…");
    try {
      const value = await invoke<string>("arweave_get", {
        proxy: settings.proxy,
        gateway: settings.gateway,
        txId,
      });
      setResult(value.slice(0, 4000));
      setStatus("Arweave response received through Tor");
    } catch (cause) {
      setStatus("");
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  return (
    <div className="app">
      {import.meta.env.VITE_WALLETCONNECT_E2E === "1" ? <WalletE2E /> : null}
      <header>
        <div>
          <p className="eyebrow">Motto Desktop</p>
          <h1>Native reader, publisher, and agent.</h1>
        </div>
        <div className="header-side">
          <div className="connection">
            <span className={tor?.IsTor ? "dot good" : "dot"} />
            {tor?.IsTor ? `Tor: ${tor.IP}` : "Tor not verified"}
          </div>
          <WalletButton />
        </div>
      </header>

      <nav className="tabs">
        {(["reader", "publisher", "agent", "library"] as const).map((item) => (
          <button key={item} className={tab === item ? "tab active" : "tab"} onClick={() => setTab(item)}>
            {item}
          </button>
        ))}
      </nav>

      <section className="panel">
        <h2>Updates</h2>
        <p>
          Update checks and downloads go through Tor. The manifest must be signed by the offline Motto
          release key, and the asset hash is verified before the file is saved. Nothing installs silently.
        </p>
        <div className="actions">
          <button onClick={checkUpdate}>Check signed release</button>
          {updateInfo?.asset ? (
            <button onClick={downloadUpdate}>Download verified asset</button>
          ) : null}
          <a className="text-link" href={updateInfo?.release_url ?? "https://github.com/mottosoup/motto-desktop/releases"}>
            Manual release page
          </a>
        </div>
        {updateStatus ? <p className="status">{updateStatus}</p> : null}
        {updateError ? <p className="error">{updateError}</p> : null}
        {updateInfo?.available ? (
          <div className="update-card">
            <strong>{updateInfo.version}</strong>
            <span>{updateInfo.notes}</span>
            {updateInfo.asset ? <span>{Math.round(updateInfo.asset.size / 1024 / 1024)} MB</span> : null}
            {downloaded ? <code>{downloaded}</code> : null}
          </div>
        ) : null}
      </section>

      <section className="settings">
        <h2>Tor-only connection</h2>
        <p>
          All Motto Sei and Arweave traffic uses the proxy below. There is no direct fallback. External
          wallets make their own connections outside Motto’s control.
        </p>
        <label>
          SOCKS5 proxy
          <input value={settings.proxy} onChange={(event) => update("proxy", event.target.value)} />
        </label>
        <label>
          Sei RPC
          <input value={settings.rpcUrl} onChange={(event) => update("rpcUrl", event.target.value)} />
        </label>
        <label>
          Arweave gateway
          <input value={settings.gateway} onChange={(event) => update("gateway", event.target.value)} />
        </label>
        <label>
          MottoMarket
          <input value={settings.contract} onChange={(event) => update("contract", event.target.value)} />
        </label>
        <div className="actions">
          <button onClick={checkTor}>Check Tor</button>
          <button onClick={checkChain}>Check Sei</button>
        </div>
        {status ? <p className="status">{status}</p> : null}
        {error ? <p className="error">{error}</p> : null}
        {chain ? <p className="fine">Chain {chain.chain_id} · block {chain.block_number}</p> : null}
      </section>

      {tab === "reader" ? (
        openChapter ? (
          <NativeChapter chapterId={openChapter} onBack={() => setOpenChapter(null)} />
        ) : (
          <section className="panel">
            <h2>Reader</h2>
            <p>Open a publisher link or chapter ID. Contract reads and Arweave fetches use the Tor settings above.</p>
            <label>
              Chapter ID
              <input
                value={chapterInput}
                onChange={(event) => setChapterInput(event.target.value)}
                placeholder="motto://chapter/0x… or 0x…"
              />
            </label>
            <button
              disabled={!/0x[0-9a-fA-F]{64}/.test(chapterInput)}
              onClick={() => {
                const match = chapterInput.match(/0x[0-9a-fA-F]{64}/);
                if (match) setOpenChapter(match[0] as Hex);
              }}
            >
              Open chapter
            </button>
            <p className="fine">Paid chapters require a connected external wallet and an agent key release.</p>
          </section>
        )
      ) : null}

      {tab === "publisher" ? <Publisher /> : null}

      {tab === "library" ? (
        <section className="panel">
          <h2>Library</h2>
          <p>Entitlements live on Sei. This list is stored only on this device.</p>
          {library.length === 0 ? <p className="fine">No chapters yet.</p> : null}
          {library.map((item) => (
            <div className="application" key={item.chapterId}>
              <div>
                <strong>{item.title}</strong>
                <p className="fine">{item.publisher}</p>
              </div>
              <button
                onClick={() => {
                  setOpenChapter(item.chapterId as Hex);
                  setTab("reader");
                }}
              >
                Open
              </button>
            </div>
          ))}
          <button onClick={() => setLibrary(loadLibrary())}>Refresh library</button>
        </section>
      ) : null}

      {tab === "agent" ? (
        <section className="panel">
          <h2>Public agent</h2>
          <p>Accept offers from publishers, release chapter keys, and earn 5% on fulfilled sales.</p>
          <div className="update-card">
            <strong>
              {agentStatus?.configured ? `Descriptor found · ${agentStatus.address ?? "unknown"}` : "No local agent descriptor"}
            </strong>
            <span>
              {agentProcess?.running
                ? "Agent process is running."
                : agentStatus?.configured
                  ? "The native app can see the agent identity."
                  : "Create an agent descriptor with the agent service, then refresh."}
            </span>
            <button onClick={refreshAgentStatus}>Refresh agent status</button>
          </div>
          <label>
            Agent binary
            <input value={agentBinary} onChange={(event) => setAgentBinary(event.target.value)} placeholder="bundled or /path/to/motto-agent" />
          </label>
          <label>
            Agent private key
            <input type="password" value={agentKey} onChange={(event) => setAgentKey(event.target.value)} />
          </label>
          <label>
            Descriptor transaction
            <input value={agentDescriptorTx} onChange={(event) => setAgentDescriptorTx(event.target.value)} placeholder="43-character Arweave id" />
          </label>
          <label>
            Arweave JWK path
            <input value={agentJwkFile} onChange={(event) => setAgentJwkFile(event.target.value)} placeholder="~/.motto/agent-arweave.json" />
          </label>
          <div className="actions">
            <button disabled={agentProcess?.running} onClick={startAgent}>Start agent</button>
            <button disabled={!agentProcess?.running} onClick={stopAgent}>Stop agent</button>
          </div>
          <p className="fine">
            The agent service is a separate binary. It watches Sei, applies to offers, releases wrapped keys,
            and handles rewraps through the configured Tor proxy.
          </p>
        </section>
      ) : null}

      <section className="panel">
        <h2>Arweave diagnostic</h2>
        <label>
          Transaction ID
          <input value={txId} onChange={(event) => setTxId(event.target.value)} placeholder="43-character id" />
        </label>
        <button disabled={!txId} onClick={fetchArweave}>Fetch through Tor</button>
        {result ? <pre>{result}</pre> : null}
      </section>

      <footer>Pre-alpha. No mainnet until the contract audit. No wallet keys are stored by this shell.</footer>
    </div>
  );
}
