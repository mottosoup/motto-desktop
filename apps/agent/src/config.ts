import { homedir } from "node:os";
import { join } from "node:path";
import { z } from "zod";

const ConfigSchema = z.object({
  chainId: z.coerce.number().int().positive(),
  rpcUrl: z.string().url(),
  contract: z.string().regex(/^0x[0-9a-fA-F]{40}$/),
  privateKey: z.string().regex(/^0x[0-9a-fA-F]{64}$/),
  proxy: z.string().min(1),
  gateway: z.string().url(),
  hpkeKeyFile: z.string().min(1),
  descriptorFile: z.string().min(1),
  pollMs: z.coerce.number().int().positive(),
  fromBlock: z.coerce.number().int().nonnegative().optional(),
  maxChapters: z.coerce.number().int().positive(),
  maxConcurrentReleases: z.coerce.number().int().positive(),
  maxOffersPerHour: z.coerce.number().int().positive(),
  capacityUnits: z.coerce.number().int().positive(),
  descriptorTx: z.string().regex(/^[A-Za-z0-9_-]{43}$/).optional(),
  arweaveJwkFile: z.string().min(1),
});

export type AgentConfig = z.infer<typeof ConfigSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AgentConfig {
  return ConfigSchema.parse({
    chainId: env.MOTTO_CHAIN_ID ?? "1329",
    rpcUrl: env.SEI_RPC_URL,
    contract: env.MOTTO_MARKET_ADDRESS,
    privateKey: env.AGENT_PRIVATE_KEY,
    proxy: env.MOTTO_TOR_PROXY ?? "socks5h://127.0.0.1:9050",
    gateway: env.MOTTO_ARWEAVE_GATEWAY ?? "https://arweave.net",
    hpkeKeyFile: env.AGENT_HPKE_KEY_FILE ?? join(homedir(), ".motto", "agent-hpke.json"),
    descriptorFile: env.AGENT_DESCRIPTOR_FILE ?? join(homedir(), ".motto", "agent-descriptor.json"),
    pollMs: env.MOTTO_POLL_MS ?? "5000",
    fromBlock: env.MOTTO_FROM_BLOCK,
    maxChapters: env.MOTTO_MAX_CHAPTERS ?? "200",
    maxConcurrentReleases: env.MOTTO_MAX_CONCURRENT_RELEASES ?? "4",
    maxOffersPerHour: env.MOTTO_MAX_OFFERS_PER_HOUR ?? "20",
    capacityUnits: env.MOTTO_CAPACITY_UNITS ?? "1",
    descriptorTx: env.AGENT_DESCRIPTOR_TX,
    arweaveJwkFile: env.AGENT_ARWEAVE_JWK_FILE ?? join(homedir(), ".motto", "agent-arweave.json"),
  });
}
