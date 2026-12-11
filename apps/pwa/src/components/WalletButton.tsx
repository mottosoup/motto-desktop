import { useEffect, useRef, useState } from "react";
import { useAccount, useConnect, useDisconnect } from "wagmi";
import { Icon } from "./Icon.js";

function short(address: string): string {
  return `${address.slice(0, 5)}…${address.slice(-4)}`;
}

export function WalletButton() {
  const { address, isConnected } = useAccount();
  const { connectors, connect, isPending, error } = useConnect();
  const { disconnect } = useDisconnect();
  const [hasInjected, setHasInjected] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    const check = async () => {
      const injected = connectors.find((connector) => connector.id === "injected");
      if (!injected) return setHasInjected(false);
      try {
        const provider = await injected.getProvider();
        if (active) setHasInjected(Boolean(provider));
      } catch {
        if (active) setHasInjected(false);
      }
    };
    void check();
    const timer = window.setTimeout(check, 750);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [connectors]);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: PointerEvent) => {
      if (!accountRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", escape);
    };
  }, [menuOpen]);

  if (isConnected && address) {
    return (
      <div className="wallet-account" ref={accountRef}>
        <button
          className="wallet-chip"
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          onClick={() => setMenuOpen((open) => !open)}
          title="Wallet menu"
        >
          <span className="wallet-dot" />
          {short(address)}
          <span className="wallet-caret">⌄</span>
        </button>
        {menuOpen ? (
          <div className="wallet-menu" role="menu">
            <p className="wallet-menu-label">Connected wallet</p>
            <p className="wallet-menu-address">{address}</p>
            <button
              role="menuitem"
              onClick={() => {
                void navigator.clipboard?.writeText(address);
                setMenuOpen(false);
              }}
            >
              Copy address
            </button>
            <button
              role="menuitem"
              className="wallet-disconnect"
              onClick={() => {
                void disconnect();
                setMenuOpen(false);
              }}
            >
              Disconnect
            </button>
          </div>
        ) : null}
      </div>
    );
  }

  const available = connectors.filter((connector) => connector.id !== "injected" || hasInjected);
  const message = error?.message.includes("Provider not found")
    ? "Open in your wallet app to connect."
    : error?.message;
  const label = (id: string) => {
    if (id === "walletConnect") return "WalletConnect";
    if (id === "injected") return "Browser wallet";
    return "Wallet";
  };

  if (available.length === 0) {
    return <span className="wallet-hint">No wallet</span>;
  }

  return (
    <div className="wallet-connect">
      {available.map((connector) => (
        <button key={connector.uid} className="wallet-chip" disabled={isPending} onClick={() => connect({ connector })}>
          <Icon name="wallet" />
          {isPending ? "Connecting…" : label(connector.id)}
        </button>
      ))}
      {message ? <small className="wallet-error">{message}</small> : null}
    </div>
  );
}
