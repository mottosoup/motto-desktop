import { readFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { SignClient } from "@walletconnect/sign-client";
import { privateKeyToAccount } from "viem/accounts";
import { stringToHex, verifyMessage } from "viem";

const projectId = process.env.VITE_WALLETCONNECT_PROJECT_ID ?? "feb8a0e30bb3716d5233f91ca58c4875";
const logPath = "/tmp/motto-wc-e2e.jsonl";
const account = privateKeyToAccount("0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d");

async function events() {
  try {
    const raw = await readFile(logPath, "utf8");
    return raw.trim().split("\n").filter(Boolean).map((line) => JSON.parse(line));
  } catch {
    return [];
  }
}

async function waitFor(kind, timeout = 60000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const found = (await events()).find((event) => event.kind === kind);
    if (found) return found.value;
    await delay(250);
  }
  throw new Error(`timeout waiting for ${kind}`);
}

const client = await SignClient.init({
  projectId,
  relayUrl: "wss://relay.walletconnect.org",
  metadata: {
    name: "Motto E2E Wallet",
    description: "Automated WalletConnect test wallet",
    url: "https://motto.mottosoup.com",
    icons: [],
  },
});

let approved = false;
client.on("session_proposal", async (proposal) => {
  const namespaces = {};
  const requested = {
    ...(proposal.params.optionalNamespaces ?? {}),
    ...(proposal.params.requiredNamespaces ?? {}),
  };
  if (Object.keys(requested).length === 0) {
    requested.eip155 = {
      chains: ["eip155:1328"],
      methods: ["personal_sign", "eth_sendTransaction"],
      events: ["chainChanged", "accountsChanged"],
    };
  }
  for (const [key, value] of Object.entries(requested)) {
    namespaces[key] = {
      accounts: value.chains.map((chain) => `${chain}:${account.address}`),
      methods: value.methods,
      events: value.events,
    };
  }
  await client.approve({ id: proposal.id, namespaces });
  approved = true;
  console.log("approved session");
});

client.on("session_request", async (event) => {
  const { topic, params, id } = event;
  if (params.request.method === "personal_sign") {
    const message = params.request.params[0];
    const signature = await account.signMessage({ message: { raw: message } });
    await client.respond({ topic, response: { id, jsonrpc: "2.0", result: signature } });
    console.log("signed request", signature);
    return;
  }
  await client.respond({
    topic,
    response: { id, jsonrpc: "2.0", error: { code: 4200, message: "unsupported method" } },
  });
});

const uri = await waitFor("uri");
console.log("pairing");
await client.pair({ uri });

const signature = await waitFor("signature", 90000);
const valid = await verifyMessage({
  address: account.address,
  message: { raw: stringToHex("Motto WalletConnect Tor E2E") },
  signature,
});
console.log(JSON.stringify({ approved, valid, signature }));
if (!approved || !valid) process.exit(1);
await delay(1000);
await client.disconnect({ topic: client.session.getAll()[0].topic, reason: { code: 6000, message: "done" } }).catch(() => undefined);
process.exit(0);
