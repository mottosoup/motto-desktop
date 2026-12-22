import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAccount, usePublicClient } from "wagmi";
import { mottoMarketAbi } from "@motto/protocol";
import { Icon } from "../components/Icon.js";
import { WalletButton } from "../components/WalletButton.js";
import { ActionOverlay } from "../components/ActionOverlay.js";
import { fetchChapter } from "../catalog.js";
import { hasMarket, marketAddress, marketDeploymentBlock, sei } from "../config.js";
import { loadLibrary, saveLibraryItem } from "../library.js";
import { loadFollows, unfollowPublisher, type PublisherProfile } from "../publishers.js";
import { loadKey } from "../keystore.js";
import { syncPurchaseIndex } from "../purchase-index.js";

export function ProfilePage() {
  const { address } = useAccount();
  const publicClient = usePublicClient({ chainId: sei.id });
  const [follows, setFollows] = useState<PublisherProfile[]>([]);
  const [restoring, setRestoring] = useState(false);
  const [restoreStatus, setRestoreStatus] = useState("");

  useEffect(() => {
    setFollows(loadFollows());
  }, []);

  async function restore() {
    if (!address || !publicClient || !marketAddress || !hasMarket) {
      setRestoreStatus("Connect a wallet first.");
      return;
    }
    setRestoring(true);
    let found = 0;
    let needKey = 0;
    let skipped = 0;
    try {
      setRestoreStatus("Scanning Sei for your purchases…");
      const ids = await syncPurchaseIndex(publicClient, address, ({ scannedTo, latest, count }) => {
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
          address: marketAddress,
          abi: mottoMarketAbi,
          functionName: "getPurchase",
          args: [id, address],
        })) as { released: boolean };
        if (!purchase.released) continue;
        const key = await loadKey(id);
        if (!key) needKey += 1;
        saveLibraryItem({
          chapterId: id,
          title: chapter.title,
          publisher: chapter.publisher,
          content: chapter.manifest.content,
          savedAt: Date.now(),
          needsKey: !key,
        });
        found += 1;
      }
      setRestoreStatus(found > 0
        ? `Restored ${found} purchase${found === 1 ? "" : "s"}${needKey > 0 ? `; ${needKey} need key recovery` : ""}${skipped > 0 ? `; ${skipped} could not be loaded` : ""}.`
        : `No released purchases found${skipped > 0 ? `; ${skipped} could not be loaded` : ""}.`);
    } catch (cause) {
      setRestoreStatus(cause instanceof Error ? cause.message : "Could not restore purchases.");
    } finally {
      setRestoring(false);
    }
  }

  return (
    <section className="screen">
      <div className="topbar">
        <h1 className="screen-title">Profile</h1>
        <div className="topfill" />
      </div>
      <div className="profile-head">
        <div className="avatar">{address ? address.slice(2, 3).toUpperCase() : "R"}</div>
        <div>
          <h2>{address ? `${address.slice(0, 6)}…${address.slice(-4)}` : "Reader"}</h2>
          <p>{address ? "External wallet · Sei" : "Browsing without a wallet"}</p>
        </div>
      </div>

      <div className="settings-label">Wallet</div>
      {address ? (
        <div className="store-mini">
          <span className="store-mark ink"><Icon name="wallet" /></span>
          <div className="grow"><strong>{address.slice(0, 8)}…{address.slice(-4)}</strong><small>External wallet · Sei</small></div>
          <span className="chip mint">Connected</span>
        </div>
      ) : (
        <div className="profile-wallet">
          <p className="muted small">Connect only when you want to buy or restore purchases.</p>
          <WalletButton />
        </div>
      )}

      <div className="settings-label">Publishers</div>
      {follows.map((publisher) => (
        <div className="store-mini" key={publisher.address}>
          <span className={`store-mark ${publisher.accent}`}>{publisher.name.slice(0, 1).toUpperCase()}</span>
          <div className="grow"><strong>{publisher.name}</strong><small>{publisher.bio}</small></div>
          <Link className="text-btn" to={`/publisher/${publisher.address}`}>Open</Link>
          <button className="text-btn" onClick={() => setFollows(unfollowPublisher(publisher.address))}>Unfollow</button>
        </div>
      ))}
      <Link className="profile-row" to="/welcome"><Icon name="plus" /><span>Add another publisher</span><small>Link or address</small></Link>

      <div className="settings-label">Reading</div>
      <Link className="profile-row" to="/library"><Icon name="book" /><span>Library</span><small>{loadLibrary().length} chapter{loadLibrary().length === 1 ? "" : "s"}</small></Link>
      <Link className="profile-row" to="/downloads"><Icon name="download" /><span>Downloads</span><small>Offline chapters</small></Link>
      <button className="profile-row" disabled={restoring} onClick={() => void restore()}>
        <Icon name="shield" /><span>{restoring ? "Restoring…" : "Restore purchases"}</span><small>From Sei</small>
      </button>
      <div className="notice neutral">
        <Icon name="shield" />
        <span><b>Motto never asks for your seed phrase.</b> Connect the wallet you used to buy. Restore finds paid chapters from that wallet's Purchased events on Sei. Reading a restored chapter still needs its key on this device or a successful key rewrap.</span>
      </div>
      {restoreStatus ? <p className="fine">{restoreStatus}</p> : null}
      <p className="fine">The Reader PWA uses ordinary HTTPS. It is not a privacy client.</p>
      <p className="fine">Motto Reader v{__APP_VERSION__}</p>
      {restoring ? <ActionOverlay title="Restoring purchases" message={restoreStatus || "Checking your wallet on Sei…"} /> : null}
    </section>
  );
}
