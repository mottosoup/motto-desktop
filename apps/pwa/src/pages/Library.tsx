import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Cover } from "../components/Cover.js";
import { Icon } from "../components/Icon.js";
import { loadLibrary, type LibraryItem } from "../library.js";

export function LibraryPage() {
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [filter, setFilter] = useState<"all" | string>("all");

  useEffect(() => {
    setItems(loadLibrary());
  }, []);

  const publishers = Array.from(new Set(items.map((item) => item.publisher)));
  const visible = filter === "all" ? items : items.filter((item) => item.publisher === filter);

  return (
    <section className="screen">
      <div className="topbar">
        <h1 className="screen-title">Library</h1>
        <div className="topfill" />
        <span className="icon-btn" aria-hidden="true"><Icon name="filter" /></span>
      </div>
      {items.length > 0 ? (
        <div className="filter-row">
          <button className={`filter-chip ${filter === "all" ? "active" : ""}`} onClick={() => setFilter("all")}>All purchases</button>
          {publishers.map((publisher) => (
            <button key={publisher} className={`filter-chip ${filter === publisher ? "active" : ""}`} onClick={() => setFilter(publisher)}>
              {publisher.slice(0, 6)}…
            </button>
          ))}
        </div>
      ) : null}
      {visible.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon"><Icon name="book" /></div>
          <h2>Your library is empty.</h2>
          <p>Buy a chapter or save a free one. Purchases stay here even if you later unfollow the publisher.</p>
          <Link className="btn primary" to="/">Find a publisher</Link>
        </div>
      ) : (
        <>
          {visible.map((item) => (
            <Link className="library-row" key={item.chapterId} to={`/chapter/${item.chapterId}`}>
              <Cover title={item.title} seed={item.chapterId} />
              <div>
                <h3>{item.title}</h3>
                <p>{item.publisher.slice(0, 6)}…{item.publisher.slice(-4)} · saved on this device</p>
                <span className={`chip ${item.needsKey ? "apricot" : "mint"}`}>{item.needsKey ? "Key needed" : "Owned"}</span>
              </div>
            </Link>
          ))}
          <div className="notice neutral">
            <Icon name="info" />
            <span><b>Library is global.</b> Unfollowing a publisher never removes a purchase.</span>
          </div>
        </>
      )}
    </section>
  );
}
