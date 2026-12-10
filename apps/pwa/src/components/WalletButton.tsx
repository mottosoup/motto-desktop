import { useAccount, useConnect, useDisconnect } from "wagmi";

function short(address: string): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export function WalletButton() {
  const { address, isConnected } = useAccount();
  const { connectors, connect, isPending, error } = useConnect();
  const { disconnect } = useDisconnect();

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

  return (
    <div className="wallet-connect">
      {connectors.map((connector) => (
        <button key={connector.uid} disabled={isPending} onClick={() => connect({ connector })}>
          {isPending ? "Connecting…" : `Connect ${connector.name}`}
        </button>
      ))}
      {error ? <small className="error">{error.message}</small> : null}
    </div>
  );
}
