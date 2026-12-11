import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { formatEther } from "viem";
import { Cover } from "../components/Cover.js";
import { Icon } from "../components/Icon.js";
import { usePublisherCatalog } from "../catalog.js";
import {
  currentPublisher,
  demoPublisher,
  loadFollows,
  setCurrentPublisher,
  type PublisherProfile,
} from "../publishers.js";
import { Welcome } from "./Welcome.js";

export function Home() {
  const navigate = useNavigate();
  const [follows, setFollows] = useState<PublisherProfile[]>(() => loadFollows());
  const [publisher, setPublisher] = useState<PublisherProfile | undefined>(() => currentPublisher());
  const [tab, setTab] = useState<"latest" | "catalog">("latest");

  useEffect(() => {
    const next = loadFollows();
    setFollows(next);
    setPublisher(currentPublisher() ?? next[0]);
  }, []);

  const catalog = usePublisherCatalog(publisher?.address);
  const chapters = catalog.data ?? [];
  const latest = chapters[chapters.length - 1];
  const ordered = useMemo(() => [...chapters].reverse(), [chapters]);

  function choose(next: PublisherProfile) {
    setCurrentPublisher(next.address);
    setPublisher(next);
  }

  if (!publisher || follows.length === 0) return <Welcome />;

  return (
    <section className="screen home">
      <div className="home-main">
      <div className="store-rail" aria-label="Followed publishers">
        {follows.map((entry) => (
          <button
            key={entry.address}
            className={`rail-store ${entry.address === publisher.address ? "active" : ""}`}
            onClick={() => choose(entry)}
          >
            <span className={`store-mark ${entry.accent}`}>{entry.name.slice(0, 1).toUpperCase()}</span>
            <small>{entry.name}</small>
          </button>
        ))}
        <button className="rail-add" onClick={() => navigate("/welcome")} aria-label="Add publisher">
          <Icon name="plus" />
        </button>
      </div>

      <div className="home-tabs">
        <button className={`home-tab ${tab === "latest" ? "active" : ""}`} onClick={() => setTab("latest")}>Latest</button>
        <button className={`home-tab ${tab === "catalog" ? "active" : ""}`} onClick={() => setTab("catalog")}>Catalog</button>
      </div>

      <div className="section-title">
        <h2>From {publisher.name}</h2>
        <Link className="text-btn" to={`/publisher/${publisher.address}`}>
          Publisher page <Icon name="next" />
        </Link>
      </div>

      {catalog.isLoading ? <p className="muted small">Reading Sei…</p> : null}
      {catalog.error ? <div className="notice danger"><Icon name="warning" /><span>Could not load this publisher’s catalog.</span></div> : null}
      {!catalog.isLoading && chapters.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon"><Icon name="book" /></div>
          <h2>Nothing published yet.</h2>
          <p>This publisher hasn’t listed a chapter. Follow them to see new work when it arrives.</p>
        </div>
      ) : null}

      {tab === "latest" && latest ? (
        <>
          <Link className="continue-card" to={`/chapter/${latest.id}`}>
            <Cover title={latest.title} seed={latest.id} />
            <div className="continue-info">
              <p className="eyebrow">{publisher.name}</p>
              <h3>{latest.title}</h3>
              <p className="byline">Chapter {latest.index} · {latest.free ? "Free" : `${formatEther(latest.price)} SEI`}</p>
              <span className="btn primary compact">Read chapter</span>
            </div>
          </Link>
          <div className="section-title"><h2>All chapters</h2></div>
          <div className="book-grid">
            {ordered.map((chapter) => (
              <Link className="book-card" key={chapter.id} to={`/chapter/${chapter.id}`}>
                <Cover title={chapter.title} seed={chapter.id} />
                <h3>{chapter.title}</h3>
                <p>Chapter {chapter.index} · {chapter.free ? "Free" : `${formatEther(chapter.price)} SEI`}</p>
              </Link>
            ))}
          </div>
        </>
      ) : null}

      {tab === "catalog" ? (
        <div className="book-grid">
          {ordered.map((chapter) => (
            <Link className="book-card" key={chapter.id} to={`/chapter/${chapter.id}`}>
              <Cover title={chapter.title} seed={chapter.id} />
              <h3>{chapter.title}</h3>
              <p>Chapter {chapter.index} · {chapter.free ? "Free" : `${formatEther(chapter.price)} SEI`}</p>
            </Link>
          ))}
        </div>
      ) : null}

      {demoPublisher && publisher.address === demoPublisher.address ? (
        <p className="fine">Hosted demo on Sei testnet. No mainnet, no real-money use.</p>
      ) : null}
      </div>
      <aside className="home-rail">
        <div className="publisher-mini">
          <div className={`store-mark ${publisher.accent}`}>{publisher.name.slice(0, 1).toUpperCase()}</div>
          <div className="grow">
            <p className="eyebrow">Publisher</p>
            <strong>{publisher.name}</strong>
            <p className="home-rail-bio">{publisher.bio}</p>
            <Link className="text-btn" to={`/publisher/${publisher.address}`}>Open publisher page</Link>
          </div>
        </div>
        <div className="detail-list">
          <div className="detail-row"><span>Chapters</span><strong>{chapters.length}</strong></div>
          <div className="detail-row"><span>Network</span><strong>Sei testnet</strong></div>
          <div className="detail-row"><span>Discovery</span><strong>None</strong></div>
        </div>
        <div className="notice neutral">
          <Icon name="info" />
          <span>Follows are local. The publisher shares links directly; there is no global feed.</span>
        </div>
      </aside>
    </section>
  );
}
