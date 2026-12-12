import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Cover } from "../components/Cover.js";
import { Icon } from "../components/Icon.js";
import { LoadingScreen } from "../components/LoadingScreen.js";
import { loadDownloads, removeDownload, type DownloadRecord } from "../downloads.js";

export function DownloadsPage() {
  const [items, setItems] = useState<DownloadRecord[]>([]);
  const [loading, setLoading] = useState(true);

  async function refresh() {
    setItems(await loadDownloads());
    setLoading(false);
  }

  useEffect(() => {
    void refresh();
  }, []);

  if (loading) return <LoadingScreen label="Loading downloads…" />;

  return (
    <section className="screen">
      <div className="topbar">
        <h1 className="screen-title">Downloads</h1>
        <div className="topfill" />
      </div>
      <p className="screen-sub">Read offline. Removing a download never removes your entitlement.</p>
      {items.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon"><Icon name="download" /></div>
          <h2>No downloads.</h2>
          <p>Open an owned chapter and choose “Download for offline”.</p>
          <Link className="btn secondary" to="/library">Open library</Link>
        </div>
      ) : null}
      {items.map((item) => (
        <div className="library-row" key={item.chapterId}>
          <Cover title={item.title} seed={item.chapterId} />
          <div>
            <h3>{item.title}</h3>
            <p>{(item.blob.size / 1024 / 1024).toFixed(1)} MB · {new Date(item.savedAt).toLocaleDateString()}</p>
            <span className="chip mint">Downloaded</span>
            <div className="download-actions">
              <Link className="text-btn" to={`/chapter/${item.chapterId}`}>Read</Link>
              <button
                className="text-btn danger-text"
                onClick={async () => {
                  await removeDownload(item.chapterId);
                  await refresh();
                }}
              >
                <Icon name="trash" /> Remove
              </button>
            </div>
          </div>
        </div>
      ))}
    </section>
  );
}
