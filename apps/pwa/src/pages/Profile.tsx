import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAccount, usePublicClient } from "wagmi";
import { mottoMarketAbi } from "@motto/protocol";
import { Icon } from "../components/Icon.js";
import { WalletButton } from "../components/WalletButton.js";
import { ActionOverlay } from "../components/ActionOverlay.js";
import { fetchCatalog } from "../catalog.js";
import { hasMarket, marketAddress, sei } from "../config.js";
import { loadLibrary, saveLibraryItem } from "../library.js";
import { loadFollows, unfollowPublisher, type PublisherProfile } from "../publishers.js";
import { loadKey } from "../keystore.js";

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
    try {
      const publishers = [...new Set([
        ...follows.map((publisher) => publisher.address),
        ...loadLibrary().map((item) => item.publisher),
      ])] as `0x${string}`[];
      if (publishers.length === 0) {
        setRestoreStatus("No publishers to search. Follow the publisher or open a known chapter first, then restore again.");
        return;
      }
      setRestoreStatus("Checking your purchases on Sei…");
      for (const publisher of publishers) {
        const chapters = await fetchCatalog(publicClient, publisher);
        for (const chapter of chapters) {
          const purchase = (await publicClient.readContract({
            address: marketAddress,
            abi: mottoMarketAbi,
            functionName: "getPurchase",
            args: [chapter.id, address],
          })) as { released: boolean };
          if (purchase.released) {
            const key = await loadKey(chapter.id);
            if (!key) needKey += 1;
            saveLibraryItem({
              chapterId: chapter.id,
              title: chapter.title,
              publisher: chapter.publisher,
              content: chapter.manifest.content,
              savedAt: Date.now(),
              needsKey: !key,
            });
            found += 1;
          }
        }
      }
      setRestoreStatus(found > 0
        ? `Restored ${found} purchase${found === 1 ? "" : "s"}${needKey > 0 ? `; ${needKey} need key recovery` : ""}.`
        : "No released purchases found for these publishers.");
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
        <Icon name="shield" /><span>{restoring ? "Restoring…" : "Restore purchases"}</span><small>Known publishers</small>
      </button>
      <div className="notice neutral">
        <Icon name="shield" />
        <span><b>Motto never asks for your seed phrase.</b> Connect the wallet you used to buy. Restore searches publishers you follow and publishers already in your library; it cannot discover a publisher you have never followed or opened.</span>
      </div>
      {restoreStatus ? <p className="fine">{restoreStatus}</p> : null}
      <p className="fine">The Reader PWA uses ordinary HTTPS. It is not a privacy client.</p>
      <p className="fine">Motto Reader v{__APP_VERSION__}</p>
      {restoring ? <ActionOverlay title="Restoring purchases" message={restoreStatus || "Checking your wallet on Sei…"} /> : null}
    </section>
  );
}
