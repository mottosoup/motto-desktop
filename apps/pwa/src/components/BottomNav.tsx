import { NavLink } from "react-router-dom";
import { Icon, type IconName } from "./Icon.js";

const items: Array<{ to: string; label: string; icon: IconName }> = [
  { to: "/", label: "Home", icon: "home" },
  { to: "/library", label: "Library", icon: "book" },
  { to: "/downloads", label: "Downloads", icon: "download" },
  { to: "/profile", label: "Profile", icon: "user" },
];

export function BottomNav() {
  return (
    <nav className="bottom-nav" aria-label="Main navigation">
      {items.map((item) => (
        <NavLink key={item.to} to={item.to} end={item.to === "/"} className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}>
          <span className="nav-icon"><Icon name={item.icon} /></span>
          {item.label}
        </NavLink>
      ))}
    </nav>
  );
}
