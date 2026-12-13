import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { formatEther, type Address } from "viem";
import { formatUsd, usdValue } from "@motto/protocol";
import { useUsdPrices } from "../prices.js";
import { Cover } from "../components/Cover.js";
import { Icon } from "../components/Icon.js";
import { LoadingScreen } from "../components/LoadingScreen.js";
import { usePublisherCatalog } from "../catalog.js";
import {
  followPublisher,
  loadFollows,
  profileFor,
  unfollowPublisher,
} from "../publishers.js";

export function PublisherPage() {
  const { address: raw } = useParams();
  const address = raw as Address | undefined;
  const profile = address ? profileFor(address) : undefined;
  const [following, setFollowing] = useState(() => Boolean(address && loadFollows().some((entry) => entry.address === address.toLowerCase())));
  const catalog = usePublisherCatalog(address);
  const prices = useUsdPrices();

  function priceLabel(value: bigint): string {
    return `${formatEther(value)} SEI${prices.data ? ` · ≈ ${formatUsd(usdValue(value, 18, prices.data.sei))}` : ""}`;
  }
  const chapters = catalog.data ?? [];

  if (!address || !profile) return <p className="error">Invalid publisher link.</p>;
  if (catalog.isLoading) return <LoadingScreen label="Loading publisher catalog…" />;

  return (
    <section className="screen">
      <div className="publisher-hero">
        <span className="verified"><Icon name="check" /> Publisher</span>
        <span className={`store-mark lg ${profile.accent}`}>{profile.name.slice(0, 1).toUpperCase()}</span>
        <div className="hero-copy">
          <h1>{profile.name}</h1>
          <p>{profile.handle}</p>
        </div>
      </div>
      <p className="store-copy">{profile.bio}</p>
      <div className="store-actions">
        <button
          className={`btn ${following ? "secondary" : "primary"}`}
          onClick={() => {
            if (following) {
              unfollowPublisher(address);
              setFollowing(false);
            } else {
              followPublisher(profile);
              setFollowing(true);
            }
          }}
        >
          {following ? "Following" : "Follow publisher"}
        </button>
        <button
          className="icon-btn"
          aria-label="Copy publisher link"
          onClick={() => void navigator.clipboard?.writeText(`${window.location.origin}/publisher/${address}`)}
        >
          <Icon name="share" />
        </button>
      </div>
      <div className="notice neutral">
        <Icon name="info" />
        <span>Following changes your local list only. It never locks or unlocks a chapter.</span>
      </div>
      <div className="section-title"><h2>Catalog</h2><span className="chip outline">{chapters.length}</span></div>
      {catalog.error ? (
        <div className="notice danger">
          <Icon name="warning" />
          <span>Could not load this publisher’s catalog.</span>
          <button className="text-btn" onClick={() => void catalog.refetch()}>Retry</button>
        </div>
      ) : null}
      {!catalog.isLoading && !catalog.error && chapters.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon"><Icon name="book" /></div>
          <h2>No chapters yet.</h2>
          <p>This publisher hasn’t published a chapter on this network.</p>
        </div>
      ) : null}
      <div className="book-grid">
        {[...chapters].reverse().map((chapter) => (
          <Link className="book-card" key={chapter.id} to={`/chapter/${chapter.id}`}>
            <Cover title={chapter.title} seed={chapter.id} />
            <h3>{chapter.title}</h3>
            <p>Chapter {chapter.index} · {chapter.free ? "Free" : priceLabel(chapter.price)}</p>
          </Link>
        ))}
      </div>
    </section>
  );
}
