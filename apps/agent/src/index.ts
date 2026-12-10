import { loadConfig } from "./config.js";
import { loadIdentity } from "./identity.js";
import { createMarket } from "./market.js";
import { AgentService } from "./service.js";

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  const config = loadConfig();
  const market = createMarket(config);
  const identity = await loadIdentity(config, market.account);
  const service = new AgentService(config, market, identity);
  await service.initialize();
  if (process.argv.includes("--once")) {
    await service.tick();
    return;
  }
  process.stdout.write("motto agent running\n");
  for (;;) {
    try {
      await service.tick();
    } catch (error) {
      process.stderr.write(`${(error as Error).message}\n`);
    }
    await sleep(config.pollMs);
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
