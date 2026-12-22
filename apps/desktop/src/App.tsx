import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { AtlasIcon } from "./AtlasIcon.js";
import { NativeChapter } from "./NativeChapter.js";
import { Publisher } from "./Publisher.js";
import { loadSettings, networkProxy, saveSettings, type DesktopSettings } from "./settings.js";
import { loadLibrary, saveLibraryItem } from "./library.js";
import { addPublisher, loadPublishers } from "./follows.js";
import { fetchChapter, useNativeCatalog } from "./catalog.js";
import { useNativeWallet } from "./native-wallet.js";
import { syncPurchaseIndex } from "./purchase-index.js";
import { hasMarket, marketAddress, marketDeploymentBlock, sei } from "./wallet.js";
import { formatEther, type Address, type Hex } from "viem";
import { usePublicClient } from "wagmi";
import { WalletPage } from "./WalletPage.js";
import { NativeLoading } from "./NativeLoading.js";
import { coverImage, RemoteImage } from "./images.js";
import { PublishOverlay } from "./PublishOverlay.js";
import { usePublishJobs } from "./publish-jobs.js";
import { useUsdPrices } from "./prices.js";
import { formatUsd, mottoMarketAbi, usdValue } from "@motto/protocol";

type Tab = "reader" | "publisher" | "wallet" | "agent" | "library" | "settings";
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
  const [publisherInput, setPublisherInput] = useState("");
  const [openChapter, setOpenChapter] = useState<Hex | null>(null);
  const [library, setLibrary] = useState(loadLibrary);
  const [publishers, setPublishers] = useState<Address[]>(() => loadPublishers());
  const [publisherAddress, setPublisherAddress] = useState<Address | undefined>(() => loadPublishers()[0]);
  const [addingPublisher, setAddingPublisher] = useState(() => loadPublishers().length === 0);
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [updateStatus, setUpdateStatus] = useState("");
  const [updateError, setUpdateError] = useState("");
  const [downloaded, setDownloaded] = useState("");
  const [restoring, setRestoring] = useState(false);
  const [restoreStatus, setRestoreStatus] = useState("");
  const wallet = useNativeWallet();
  const publicClient = usePublicClient({ chainId: sei.id });
  const { jobs, requestPublisherChapters, lockedQueue } = usePublishJobs();
  const prices = useUsdPrices();
  const activePublish = jobs.find((job) => !["done", "error", "paused"].includes(job.stage));

  function priceLabel(value: bigint): string {
    return `${formatEther(value)} SEI${prices.data ? ` · ≈ ${formatUsd(usdValue(value, 18, prices.data.sei))}` : ""}`;
  }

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
    void checkTor();
  }, []);

  useEffect(() => {
    const showPublisher = () => setTab("publisher");
    window.addEventListener("motto:show-publisher", showPublisher);
    return () => window.removeEventListener("motto:show-publisher", showPublisher);
  }, []);

  function update(key: Exclude<keyof DesktopSettings, "anonymous">, value: string) {
    const next = { ...settings, [key]: value };
    setSettings(next);
    saveSettings(next);
  }

  function toggleAnonymous() {
    const next = { ...settings, anonymous: !settings.anonymous };
    setSettings(next);
    saveSettings(next);
    setTor(null);
    setChain(null);
    setError("");
    setStatus(next.anonymous ? "Anonymous mode on. Traffic uses Tor." : "Anonymous mode off. Traffic connects directly.");
  }

  async function checkTor() {
    setError("");
    if (!settings.anonymous) {
      setTor(null);
      setStatus("Anonymous mode is off. Traffic connects directly without Tor.");
      return;
    }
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
        proxy: networkProxy(settings),
        rpcUrl: settings.rpcUrl,
      });
      setChain(value);
      setStatus(settings.anonymous ? "Sei reachable through Tor" : "Sei reachable directly (anonymous mode off)");
    } catch (cause) {
      setChain(null);
      setStatus("");
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  async function checkUpdate() {
    setUpdateError("");
    setDownloaded("");
    setUpdateStatus(settings.anonymous ? "Checking signed GitHub release through Tor…" : "Checking signed GitHub release directly…");
    try {
      const value = await invoke<UpdateInfo>("check_update", { proxy: networkProxy(settings) });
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
    setUpdateStatus(settings.anonymous ? "Downloading and verifying through Tor…" : "Downloading and verifying directly…");
    try {
      const path = await invoke<string>("download_release", {
        proxy: networkProxy(settings),
        asset: updateInfo.asset,
      });
      setDownloaded(path);
      setUpdateStatus("Download verified. Install it yourself when ready.");
    } catch (cause) {
      setUpdateStatus("");
      setUpdateError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  async function restorePurchases() {
    setRestoreStatus("");
    if (!marketAddress || !hasMarket) {
      setRestoreStatus("Market address missing.");
      return;
    }
    if (!wallet.address) {
      setRestoreStatus("Create or restore a wallet first.");
      return;
    }
    if (!publicClient) {
      setRestoreStatus("Sei RPC unavailable.");
      return;
    }
    const contract = marketAddress;
    const buyer = wallet.address;
    setRestoring(true);
    let found = 0;
    let skipped = 0;
    try {
      setRestoreStatus("Scanning Sei for your purchases…");
      const ids = await syncPurchaseIndex(publicClient, buyer, ({ scannedTo, latest, count }) => {
        const total = latest - marketDeploymentBlock;
        const percent = total > 0n ? Number(((scannedTo - marketDeploymentBlock) * 100n) / total) : 100;
        setRestoreStatus(`Scanning Sei for your purchases… ${percent}% (${count} found)`);
      });
      if (ids.length === 0) {
        setRestoreStatus("No purchases found for this wallet.");
        return;
      }
      setRestoreStatus(`Checking ${ids.length} purchase${ids.length === 1 ? "" : "s"}…`);
      for (const id of ids) {
        const chapter = await fetchChapter(publicClient, id);
        if (!chapter) {
          skipped += 1;
          continue;
        }
        const purchase = (await publicClient.readContract({
          address: contract,
          abi: mottoMarketAbi,
          functionName: "getPurchase",
          args: [id, buyer],
        })) as { released: boolean };
        if (!purchase.released) continue;
        saveLibraryItem({
          chapterId: id,
          title: chapter.title,
          publisher: chapter.publisher,
          content: chapter.manifest.content,
          savedAt: Date.now(),
        });
        found += 1;
      }
      setLibrary(loadLibrary());
      setRestoreStatus(found > 0
        ? `Restored ${found} purchase${found === 1 ? "" : "s"}${skipped > 0 ? `; ${skipped} could not be loaded` : ""}.`
        : `No released purchases found${skipped > 0 ? `; ${skipped} could not be loaded` : ""}.`);
    } catch (cause) {
      setRestoreStatus(cause instanceof Error ? cause.message : "Could not restore purchases.");
    } finally {
      setRestoring(false);
    }
  }

  async function fetchArweave() {
    setError("");
    setResult("");
    setStatus("Fetching Arweave…");
    try {
      const value = await invoke<string>("arweave_get", {
        proxy: networkProxy(settings),
        gateway: settings.gateway,
        txId,
      });
      setResult(value.slice(0, 4000));
      setStatus(settings.anonymous ? "Arweave response received through Tor" : "Arweave response received directly (anonymous mode off)");
    } catch (cause) {
      setStatus("");
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  const titles: Record<Tab, { title: string; copy: string }> = {
    reader: { title: "Reader", copy: "Follow a publisher to see their chapters." },
    publisher: { title: "Publisher", copy: "" },
    agent: { title: "Public agent", copy: "Accept chapters from publishers and release keys when they sell." },
    wallet: { title: "Wallet", copy: "AR pays for publishing. SEI is only for paid chapters." },
    library: { title: "Library", copy: "Entitlements live on Sei. This list is stored on this device." },
    settings: { title: "Settings", copy: "Connection mode, updates, Arweave diagnostics, and network configuration." },
  };
  const current = titles[tab];
  const recent = library[0];
  const catalog = useNativeCatalog(publisherAddress);
  const featured = catalog.data && catalog.data.length > 0
    ? catalog.data.reduce((current, chapter) => chapter.publishedAt >= current.publishedAt ? chapter : current)
    : undefined;

  return (
    <div className="native-shell">
      <aside className="native-rail">
        <div className="native-brand"><AtlasIcon name="book" /><span>motto</span></div>
        <nav className="native-nav" aria-label="Main navigation">
          {([
            ["reader", "Reader", "home"],
            ["publisher", "Publisher", "book"],
            ["wallet", "Wallet", "wallet"],
            ["agent", "Agent", "agent"],
            ["library", "Library", "book"],
            ["settings", "Settings", "settings"],
          ] as const).map(([id, label, icon]) => (
            <button key={id} className={`native-nav-item ${tab === id ? "active" : ""}`} onClick={() => setTab(id)}>
              <AtlasIcon name={icon} />
              <span>{label}</span>
            </button>
          ))}
        </nav>
        {activePublish ? (
          <button className="native-publish-pill" onClick={() => { requestPublisherChapters(); setTab("publisher"); }}>
            <span className="dot" />
            {lockedQueue ? "Publishing paused — unlock wallet" : `Publishing Chapter ${activePublish.displayIndex ?? activePublish.chapterIndex}`}
          </button>
        ) : null}
        <div className="native-rail-spacer" />
        <div className="native-mode">
          <button
            className="native-mode-toggle"
            type="button"
            role="switch"
            aria-checked={settings.anonymous}
            onClick={toggleAnonymous}
          >
            <span>
              <strong>Anonymous mode</strong>
              <small>{settings.anonymous ? "On · Tor" : "Off · direct"}</small>
            </span>
            <span className={`native-mode-switch ${settings.anonymous ? "on" : ""}`} aria-hidden="true"><i /></span>
          </button>
          {settings.anonymous ? null : <p className="native-mode-warning">Direct connections expose your IP.</p>}
        </div>

      </aside>

      <main className="native-main">
        <header className="native-head">
          <div>
            <h1>{current.title}</h1>
            {current.copy ? <p>{current.copy}</p> : null}
          </div>

        </header>

        <div className="native-content">
          {tab === "reader" ? (
            openChapter ? (
              <div className="native-reader-chapter"><NativeChapter chapterId={openChapter} onBack={() => setOpenChapter(null)} onOpenChapter={setOpenChapter} /></div>
            ) : (
              <section className="native-reader">
                <div className="native-reader-hero">
                  <div>
                    <p className="native-kicker">Reader</p>
                    <h2>{featured?.title ?? recent?.title ?? "Read the chapter."}<br />{featured || recent ? "Continue where you left off." : "Own the access."}</h2>
                    <p>{featured ? `${featured.free ? "Free" : priceLabel(featured.price)} · Chapter ${featured.index} · ${featured.publisher.slice(0, 6)}…${featured.publisher.slice(-4)}` : recent ? `${recent.publisher.slice(0, 6)}…${recent.publisher.slice(-4)} · saved on this device` : "No discovery feed. Follow a publisher to see their chapters. Free chapters need no wallet."}</p>
                    {featured ? <button className="native-hero-cta" onClick={() => setOpenChapter(featured.id)}>Read latest chapter</button> : recent ? <button className="native-hero-cta" onClick={() => setOpenChapter(recent.chapterId as Hex)}>Continue reading</button> : null}
                  </div>
                  <div className="native-hero-art" aria-hidden="true">
                    <span />
                    <span />
                    <span />
                  </div>
                </div>
                {publishers.length > 0 ? (
                  <div className="native-publishers" aria-label="Followed publishers">
                    {publishers.map((address) => (
                      <button
                        key={address}
                        className={`native-publisher-chip ${address === publisherAddress ? "active" : ""}`}
                        onClick={() => setPublisherAddress(address)}
                      >
                        {address.slice(0, 6)}…{address.slice(-4)}
                      </button>
                    ))}
                  </div>
                ) : null}
                {!publisherAddress || addingPublisher ? (
                  <div className="native-open">
                    <div>
                      <p className="native-kicker">Follow a publisher</p>
                      <p>Enter the address they shared with you.</p>
                    </div>
                    <div className="native-open-row">
                      <input value={publisherInput} onChange={(event) => setPublisherInput(event.target.value)} placeholder="0x…" />
                      <button disabled={!/^0x[0-9a-fA-F]{40}$/.test(publisherInput.trim())} onClick={() => {
                        const address = publisherInput.trim() as Address;
                        const next = addPublisher(address);
                        setPublishers(next);
                        setPublisherAddress(address.toLowerCase() as Address);
                        setPublisherInput("");
                        setAddingPublisher(false);
                      }}>Follow</button>
                    </div>
                  </div>
                ) : null}
                <div className="native-section-head"><h2>{publisherAddress ? "Publisher catalog" : "On this device"}</h2><div className="native-actions">{publishers.length > 0 && !addingPublisher ? <button onClick={() => setAddingPublisher(true)}>Add publisher</button> : null}<button onClick={() => setLibrary(loadLibrary())}>Refresh</button></div></div>
                {catalog.isLoading ? <NativeLoading compact label="Reading the publisher…" /> : null}
                {catalog.error ? <p className="native-error">Could not load this publisher.</p> : null}
                {catalog.data && catalog.data.length > 0 ? (
                  <div className="native-grid">
                    {[...catalog.data].reverse().map((chapter) => (
                      <button className="native-book" key={chapter.id} onClick={() => setOpenChapter(chapter.id)}>
                        <RemoteImage className="native-cover" src={coverImage(chapter.id)} />
                        <strong>{chapter.title}</strong>
                        <small>Chapter {chapter.index} · {chapter.free ? "Free" : priceLabel(chapter.price)}</small>
                      </button>
                    ))}
                  </div>
                ) : !publisherAddress && library.length === 0 ? <p className="native-empty">No chapters yet. Follow a publisher to start.</p> : publisherAddress && !catalog.isLoading && !catalog.error && (!catalog.data || catalog.data.length === 0) ? <p className="native-empty">This publisher has no chapters yet.</p> : !publisherAddress ? (
                  <div className="native-grid">
                    {library.map((item) => (
                      <button className="native-book" key={item.chapterId} onClick={() => setOpenChapter(item.chapterId as Hex)}>
                        <RemoteImage className="native-cover" src={coverImage(item.chapterId)} />
                        <strong>{item.title}</strong>
                        <small>{item.publisher.slice(0, 6)}…{item.publisher.slice(-4)}</small>
                      </button>
                    ))}
                  </div>
                ) : null}
              </section>
            )
          ) : null}

          {tab === "publisher" ? <Publisher onOpenChapter={(chapterId) => { setOpenChapter(chapterId); setTab("reader"); }} /> : null}

          {tab === "wallet" ? <WalletPage /> : null}

          {tab === "library" ? (
            <section className="native-reader">
              <div className="native-section-head">
                <h2>Your chapters</h2>
                <div className="native-actions">
                  <button disabled={restoring || !wallet.address} onClick={() => void restorePurchases()}>{restoring ? "Restoring…" : "Restore purchases"}</button>
                  <button onClick={() => setLibrary(loadLibrary())}>Refresh</button>
                </div>
              </div>
              {restoreStatus ? <p className="native-fine">{restoreStatus}</p> : null}
              {library.length === 0 ? <p className="native-empty">No chapters yet.</p> : (
                <div className="native-grid">
                  {library.map((item) => (
                    <button className="native-book" key={item.chapterId} onClick={() => { setOpenChapter(item.chapterId as Hex); setTab("reader"); }}>
                      <RemoteImage className="native-cover" src={coverImage(item.chapterId)} />
                      <strong>{item.title}</strong>
                      <small>{item.publisher}</small>
                    </button>
                  ))}
                </div>
              )}
            </section>
          ) : null}

          {tab === "agent" ? (
            <section className="native-reader">
              <div className="native-agent-card">
                <div>
                  <p className="native-kicker">Public agent</p>
                  <h2>{agentStatus?.configured ? agentStatus.address ?? "Descriptor found" : "No local agent descriptor"}</h2>
                  <p>{agentProcess?.running ? "Agent process is running." : agentStatus?.configured ? "The app can see the agent identity." : "Create an agent descriptor with the agent service, then refresh."}</p>
                </div>
                <button onClick={() => void refreshAgentStatus()}>Refresh</button>
              </div>
              <div className="native-form-grid">
                <label>Agent binary<input value={agentBinary} onChange={(event) => setAgentBinary(event.target.value)} placeholder="bundled or /path/to/motto-agent" /></label>
                <label>Agent private key<input type="password" value={agentKey} onChange={(event) => setAgentKey(event.target.value)} /></label>
                <label>Descriptor transaction<input value={agentDescriptorTx} onChange={(event) => setAgentDescriptorTx(event.target.value)} placeholder="43-character Arweave id" /></label>
                <label>Arweave JWK path<input value={agentJwkFile} onChange={(event) => setAgentJwkFile(event.target.value)} placeholder="~/.motto/agent-arweave.json" /></label>
              </div>
              <div className="native-actions">
                <button disabled={!agentKey || agentProcess?.running} onClick={startAgent}>Start agent</button>
                <button disabled={!agentProcess?.running} onClick={stopAgent}>Stop agent</button>
              </div>
              {error ? <p className="native-error">{error}</p> : null}
              <p className="native-fine">The agent service is separate and always uses the Tor proxy configured in Settings. It watches Sei, applies to offers, releases wrapped keys, and handles rewraps.</p>
            </section>
          ) : null}

          {tab === "settings" ? (
            <section className="native-settings">
              <div className="native-panel">
                <div className="native-section-head"><h2>Updates</h2><span className="native-chip">Signed</span></div>
                <p>{settings.anonymous ? "Update checks and downloads use Tor." : "Update checks and downloads connect directly."} The manifest must be signed by the offline release key; the asset hash is verified before saving.</p>
                <div className="native-actions">
                  <button onClick={checkUpdate}>Check</button>
                  {updateInfo?.asset ? <button onClick={downloadUpdate}>Download</button> : null}
                  <a className="native-link" href={updateInfo?.release_url ?? "https://github.com/mottosoup/motto-desktop/releases"}>Release page</a>
                </div>
                {updateStatus ? <p className="native-status">{updateStatus}</p> : null}
                {updateError ? <p className="native-error">{updateError}</p> : null}
                {updateInfo?.available ? <div className="native-update"><strong>{updateInfo.version}</strong><span>{updateInfo.notes}</span>{updateInfo.asset ? <span>{Math.round(updateInfo.asset.size / 1024 / 1024)} MB</span> : null}{downloaded ? <code>{downloaded}</code> : null}</div> : null}
              </div>

              <div className="native-panel">
                <div className="native-section-head"><h2>{settings.anonymous ? "Anonymous connection" : "Direct connection"}</h2><span className={`native-chip ${settings.anonymous && tor?.IsTor ? "good" : ""}`}>{settings.anonymous ? (tor?.IsTor ? "Tor verified" : "Tor not verified") : "Not anonymous"}</span></div>
                <p>{settings.anonymous ? "Sei, Arweave, price, cover, and update traffic uses the SOCKS5 proxy below, with no direct fallback. Keys and signing stay in this app." : "Anonymous mode is off. Sei, Arweave, price, cover, and update traffic connects directly and exposes your IP to those services. Keys and signing stay in this app. The agent service still uses its Tor proxy."}</p>
                <div className="native-form-grid">
                  <label>SOCKS5 proxy<input value={settings.proxy} disabled={!settings.anonymous} onChange={(event) => update("proxy", event.target.value)} /></label>
                  <label>Sei RPC<input value={settings.rpcUrl} onChange={(event) => update("rpcUrl", event.target.value)} /></label>
                  <label>Arweave gateway<input value={settings.gateway} onChange={(event) => update("gateway", event.target.value)} /></label>
                  <label>MottoMarket<input value={settings.contract} onChange={(event) => update("contract", event.target.value)} /></label>
                </div>
                <div className="native-actions">{settings.anonymous ? <button onClick={checkTor}>Check Tor</button> : null}<button onClick={checkChain}>Check Sei</button></div>
                {status ? <p className="native-status">{status}</p> : null}
                {error ? <p className="native-error">{error}</p> : null}
                {chain ? <p className="native-fine">Chain {chain.chain_id} · block {chain.block_number}</p> : null}
              </div>

              <div className="native-panel">
                <div className="native-section-head"><h2>Arweave check</h2></div>
                <div className="native-open-row">
                  <input value={txId} onChange={(event) => setTxId(event.target.value)} placeholder="43-character id" />
                  <button disabled={!txId} onClick={fetchArweave}>Fetch</button>
                </div>
                {result ? <pre>{result}</pre> : null}
              </div>
            </section>
          ) : null}
        </div>

      </main>
      <PublishOverlay />
    </div>
  );

}
