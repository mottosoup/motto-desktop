import { useEffect, useState } from "react";
import { useAccount, useConnect, useDisconnect } from "wagmi";

function short(address: string): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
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
      <div className="wallet-connected">
        <span>{short(address)}</span>
        <button className="quiet" onClick={() => disconnect()}>
          Disconnect
        </button>
      </div>
    );
  }

  const available = connectors.filter((connector) => connector.id !== "injected" || hasInjected);
  const message = error?.message.includes("Provider not found")
    ? "No browser wallet found. Open this page inside your wallet app to connect."
    : error?.message;

  if (available.length === 0) {
    return (
      <div className="wallet-empty">
        <span>No browser wallet detected.</span>
        <small>Open this page in your wallet app to pay. The free demo works without one.</small>
      </div>
    );
  }

  return (
    <div className="wallet-connect">
      {available.map((connector) => (
        <button key={connector.uid} disabled={isPending} onClick={() => connect({ connector })}>
          {isPending ? "Connecting…" : `Connect ${connector.name}`}
        </button>
      ))}
      {message ? <small className="error">{message}</small> : null}
    </div>
  );
}
