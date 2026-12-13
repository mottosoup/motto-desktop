import { Link, NavLink } from "react-router-dom";
import { Icon, type IconName } from "./Icon.js";
import { WalletButton } from "./WalletButton.js";

const links: Array<{ to: string; label: string; icon: IconName }> = [
  { to: "/", label: "Home", icon: "home" },
  { to: "/library", label: "Library", icon: "book" },
  { to: "/downloads", label: "Downloads", icon: "download" },
  { to: "/profile", label: "Profile", icon: "user" },
];

export function DesktopNav() {
  return (
    <aside className="desktop-nav">
      <Link to="/" className="desktop-brand">
        <Icon name="book" />
        <span>motto</span>
      </Link>
      <p className="desktop-kicker">Reader</p>
      <nav className="desktop-links" aria-label="Main navigation">
        {links.map((link) => (
          <NavLink
            key={link.to}
            to={link.to}
            end={link.to === "/"}
            className={({ isActive }) => `desktop-link ${isActive ? "active" : ""}`}
          >
            <Icon name={link.icon} />
            <span>{link.label}</span>
          </NavLink>
        ))}
      </nav>
      <Link to="/welcome" className="desktop-link desktop-add">
        <Icon name="plus" />
        <span>Add publisher</span>
      </Link>
      <div className="desktop-spacer" />
      <div className="desktop-wallet">
        <p className="desktop-kicker">Wallet</p>
        <WalletButton />
      </div>
      <p className="desktop-note">
        Ordinary HTTPS. Not a privacy client. Your IP is visible to Sei RPC, Arweave, CoinGecko, and your wallet provider.
      </p>
    </aside>
  );
}
