import { useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useAccount, useConnect, useWalletClient } from "wagmi";

export function WalletE2E() {
  const { connectors, connect } = useConnect();
  const { isConnected } = useAccount();
  const { data: walletClient } = useWalletClient();
  const started = useRef(false);
  const signed = useRef(false);

  useEffect(() => {
    if (started.current) return;
    const walletConnect = connectors.find((connector) => connector.id === "walletConnect");
    if (!walletConnect) return;
    started.current = true;
    void (async () => {
      try {
        const provider = (await walletConnect.getProvider()) as {
          on: (event: string, listener: (uri: string) => void) => void;
        };
        provider.on("display_uri", (uri: string) => {
          void invoke("wc_test_event", { kind: "uri", value: uri });
        });
        await connect({ connector: walletConnect });
        await invoke("wc_test_event", { kind: "connected", value: "1" });
      } catch (cause) {
        await invoke("wc_test_event", {
          kind: "error",
          value: cause instanceof Error ? cause.message : String(cause),
        });
      }
    })();
  }, [connect, connectors]);

  useEffect(() => {
    if (!isConnected || !walletClient || signed.current) return;
    signed.current = true;
    void (async () => {
      try {
        const signature = await walletClient.signMessage({ message: "Motto WalletConnect Tor E2E" });
        await invoke("wc_test_event", { kind: "signature", value: signature });
      } catch (cause) {
        await invoke("wc_test_event", {
          kind: "error",
          value: cause instanceof Error ? cause.message : String(cause),
        });
      }
    })();
  }, [isConnected, walletClient]);

  return null;
}
