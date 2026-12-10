import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { loadLibrary, type LibraryItem } from "../library.js";

export function Library() {
  const [items, setItems] = useState<LibraryItem[]>([]);

  useEffect(() => {
    setItems(loadLibrary());
  }, []);

  return (
    <section className="library">
      <p className="eyebrow">Local library</p>
      <h1>Your chapters</h1>
      <p className="lede">This list is stored on this device. Entitlements live on Sei.</p>
      {items.length === 0 ? (
        <div className="empty">
          <p>No chapters yet.</p>
          <Link to="/">Open a chapter link</Link>
        </div>
      ) : (
        <div className="grid">
          {items.map((item) => (
            <article className="card" key={item.chapterId}>
              <p className="eyebrow">{item.publisher}</p>
              <h2>{item.title}</h2>
              <Link to={`/chapter/${item.chapterId}`}>Open</Link>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
