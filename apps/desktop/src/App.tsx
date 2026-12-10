import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";

type Tab = "reader" | "publisher" | "agent";
type TorStatus = { IsTor: boolean; IP: string };
type ChainStatus = { chain_id: string; block_number: string };

const defaults = {
  proxy: "socks5h://127.0.0.1:9050",
  rpcUrl: "https://evm-rpc.sei-apis.com",
  gateway: "https://arweave.net",
};

function readSettings() {
  try {
    const raw = localStorage.getItem("motto.desktop.settings");
    return raw ? { ...defaults, ...(JSON.parse(raw) as Partial<typeof defaults>) } : defaults;
  } catch {
    return defaults;
  }
}

export function App() {
  const [tab, setTab] = useState<Tab>("reader");
  const [settings, setSettings] = useState(readSettings);
  const [tor, setTor] = useState<TorStatus | null>(null);
  const [chain, setChain] = useState<ChainStatus | null>(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [publicAgent, setPublicAgent] = useState(false);
  const [txId, setTxId] = useState("");
  const [result, setResult] = useState("");
  const [chapterId, setChapterId] = useState("");

  function update(key: keyof typeof defaults, value: string) {
    const next = { ...settings, [key]: value };
    setSettings(next);
    localStorage.setItem("motto.desktop.settings", JSON.stringify(next));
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
      <header>
        <div>
          <p className="eyebrow">Motto Desktop</p>
          <h1>Native reader, publisher, and agent.</h1>
        </div>
        <div className="connection">
          <span className={tor?.IsTor ? "dot good" : "dot"} />
          {tor?.IsTor ? `Tor: ${tor.IP}` : "Tor not verified"}
        </div>
      </header>

      <nav className="tabs">
        {(["reader", "publisher", "agent"] as const).map((item) => (
          <button key={item} className={tab === item ? "tab active" : "tab"} onClick={() => setTab(item)}>
            {item}
          </button>
        ))}
      </nav>

      <section className="settings">
        <h2>Tor-only connection</h2>
        <p>
          All app-originated Sei and Arweave traffic uses the proxy below. There is no direct fallback.
          Deep-linked wallet apps make their own connections outside Motto’s control.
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
        <div className="actions">
          <button onClick={checkTor}>Check Tor</button>
          <button onClick={checkChain}>Check Sei</button>
        </div>
        {status ? <p className="status">{status}</p> : null}
        {error ? <p className="error">{error}</p> : null}
        {chain ? <p className="fine">Chain {chain.chain_id} · block {chain.block_number}</p> : null}
      </section>

      {tab === "reader" ? (
        <section className="panel">
          <h2>Reader</h2>
          <p>Open a publisher link or chapter ID. External wallet support is next in the native build.</p>
          <label>
            Chapter ID
            <input value={chapterId} onChange={(event) => setChapterId(event.target.value)} placeholder="0x…" />
          </label>
          <button disabled title="Reader flow is being wired to the contract">Open chapter</button>
          <p className="fine">
            The PWA already implements the reader flow. Native wallet connection and the signed chapter flow are
            the next milestone.
          </p>
        </section>
      ) : null}

      {tab === "publisher" ? (
        <section className="panel">
          <h2>Publisher</h2>
          <p>
            Publish paid or free chapters. The publisher app selects agents automatically; the publisher only
            opts in to being a public agent.
          </p>
          <div className="disabled-card">
            <strong>Publisher flow</strong>
            <span>Encrypt → upload → offer → grants → manifest → Sei publish</span>
          </div>
          <p className="fine">The contract and protocol primitives are implemented. Native signing and upload are next.</p>
        </section>
      ) : null}

      {tab === "agent" ? (
        <section className="panel">
          <h2>Public agent</h2>
          <p>Accept offers from publishers, release chapter keys, and earn 5% on fulfilled sales.</p>
          <label className="switch">
            <input type="checkbox" checked={publicAgent} onChange={(event) => setPublicAgent(event.target.checked)} />
            <span>Become a public agent</span>
          </label>
          <p className="fine">
            Status: {publicAgent ? "probation" : "publisher only"} · Capacity: automatic · The agent engine is the
            next milestone.
          </p>
          <div className="disabled-card">
            <strong>Agent engine</strong>
            <span>Watch Sei → apply/accept → wrap key → release</span>
          </div>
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
