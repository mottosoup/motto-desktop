import { Link, NavLink, Route, Routes } from "react-router-dom";
import { WalletButton } from "./components/WalletButton.js";
import { ChapterPage } from "./pages/Chapter.js";
import { Home } from "./pages/Home.js";
import { Library } from "./pages/Library.js";

export function App() {
  return (
    <div className="app">
      <header className="topbar">
        <Link to="/" className="brand">Motto</Link>
        <nav>
          <NavLink to="/library">Library</NavLink>
        </nav>
        <WalletButton />
      </header>
      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/chapter/:chapterId" element={<ChapterPage />} />
          <Route path="/library" element={<Library />} />
          <Route path="*" element={<p className="error">Not found.</p>} />
        </Routes>
      </main>
      <footer>
        <span>Non-custodial. No discovery. No platform moderation.</span>
        <span>External wallets only.</span>
      </footer>
    </div>
  );
}
