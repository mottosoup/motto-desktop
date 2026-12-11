import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { WalletButton } from "../components/WalletButton.js";

export function Home() {
  const navigate = useNavigate();
  const [link, setLink] = useState("");
  const [error, setError] = useState("");

  function openLink() {
    const match = link.match(/0x[0-9a-fA-F]{64}/);
    if (!match) {
      setError("Paste a chapter link or a 32-byte chapter ID.");
      return;
    }
    setError("");
    navigate(`/chapter/${match[0]}`);
  }

  return (
    <section className="home">
      <div className="hero">
        <p className="eyebrow">Motto Reader</p>
        <h1>Read the chapter. Own the access.</h1>
        <p className="lede">
          Motto is a non-custodial comics marketplace. Publishers share links; readers keep their library
          in their wallet and on their device.
        </p>
        <div className="wallet-row">
          <WalletButton />
        </div>
      </div>

      <div className="panel">
        <h2>Open a chapter</h2>
        <p>Motto has no public discovery feed. Use the link the publisher shared with you.</p>
        <div className="link-row">
          <input
            value={link}
            onChange={(event) => setLink(event.target.value)}
            placeholder="motto://chapter/0x… or 0x…"
            onKeyDown={(event) => {
              if (event.key === "Enter") openLink();
            }}
          />
          <button onClick={openLink}>Open</button>
        </div>
        {error ? <p className="error">{error}</p> : null}
        {import.meta.env.VITE_DEMO_CHAPTER_ID ? (
          <p className="fine">
            <Link to={`/chapter/${import.meta.env.VITE_DEMO_CHAPTER_ID}`}>Try the hosted demo chapter →</Link>
          </p>
        ) : null}
        <p className="fine">
          The Reader PWA uses ordinary HTTPS. It is not a privacy client. Your IP is visible to RPC and
          Arweave gateways.
        </p>
      </div>
    </section>
  );
}
