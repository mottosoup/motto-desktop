import { describe, expect, it } from "vitest";
import { loadConfig } from "./config.js";
import { createTorFetch } from "./tor.js";

const env = {
  SEI_RPC_URL: "https://evm-rpc.sei-apis.com",
  MOTTO_MARKET_ADDRESS: `0x${"1".repeat(40)}`,
  AGENT_PRIVATE_KEY: `0x${"2".repeat(64)}`,
  AGENT_DESCRIPTOR_TX: "A".repeat(43),
};

describe("agent config", () => {
  it("loads a Tor-only configuration", () => {
    const config = loadConfig(env);
    expect(config.proxy).toBe("socks5h://127.0.0.1:9050");
    expect(config.chainId).toBe(1329);
  });

  it("rejects a clearnet proxy", () => {
    expect(() => createTorFetch("http://127.0.0.1:9050")).toThrow();
  });
});
