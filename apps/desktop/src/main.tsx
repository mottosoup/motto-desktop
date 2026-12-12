import React from "react";
import ReactDOM from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WagmiProvider } from "wagmi";
import { App } from "./App.js";
import { config } from "./wallet.js";
import { NativeWalletProvider } from "./native-wallet.js";
import { PublishJobsProvider } from "./publish-jobs.js";
import "./styles.css";

const queryClient = new QueryClient();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <WagmiProvider config={config}>
      <QueryClientProvider client={queryClient}>
        <NativeWalletProvider>
          <PublishJobsProvider>
            <App />
          </PublishJobsProvider>
        </NativeWalletProvider>
      </QueryClientProvider>
    </WagmiProvider>
  </React.StrictMode>,
);
