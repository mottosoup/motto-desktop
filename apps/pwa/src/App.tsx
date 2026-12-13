import { useEffect } from "react";
import { Link, Route, Routes, useLocation } from "react-router-dom";
import { BottomNav } from "./components/BottomNav.js";
import { DesktopNav } from "./components/DesktopNav.js";
import { Icon } from "./components/Icon.js";
import { WalletButton } from "./components/WalletButton.js";
import { ChapterPage } from "./pages/Chapter.js";
import { DownloadsPage } from "./pages/Downloads.js";
import { Home } from "./pages/Home.js";
import { LibraryPage } from "./pages/Library.js";
import { ProfilePage } from "./pages/Profile.js";
import { PublisherPage } from "./pages/Publisher.js";
import { Welcome } from "./pages/Welcome.js";

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

export function App() {
  return (
    <div className="reader-shell">
      <ScrollToTop />
      <DesktopNav />
      <main className="app">
        <header className="topbar app-topbar">
          <Link to="/" className="brand"><Icon name="book" />motto</Link>
          <div className="topfill" />
          <WalletButton />
        </header>
        <div className="app-view">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/welcome" element={<Welcome />} />
            <Route path="/publisher/:address" element={<PublisherPage />} />
            <Route path="/chapter/:chapterId" element={<ChapterPage />} />
            <Route path="/library" element={<LibraryPage />} />
            <Route path="/downloads" element={<DownloadsPage />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="*" element={<section className="screen"><div className="empty-state"><h2>Not found.</h2><Link className="btn secondary" to="/">Back home</Link></div></section>} />
          </Routes>
        </div>
        <BottomNav />
      </main>
    </div>
  );
}
