import { useEffect, useState } from "react";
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

  if (isConnected && address) {
    return (
      <button className="wallet-chip" onClick={() => disconnect()} title="Disconnect wallet">
        <span className="wallet-dot" />
        {short(address)}
      </button>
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
