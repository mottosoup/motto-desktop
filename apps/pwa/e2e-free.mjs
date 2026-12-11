import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import {
  buildFreeManifest,
  computeChapterId,
  manifestHash,
} from "@motto/protocol";
import {
  createPublicClient,
  createWalletClient,
  defineChain,
  http,
  keccak256,
  stringToHex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";

const root = new URL("../..", import.meta.url).pathname;
const anvilPort = 8555;
const gatewayPort = 8788;
const pwaPort = 4321;
const rpc = `http://127.0.0.1:${anvilPort}`;
const publisherKey = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d";
const contentId = "A".repeat(43);
const svg = new TextEncoder().encode(
  `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#17151c"/><text x="24" y="100" fill="#f7f4ee" font-size="32">Motto free chapter</text></svg>`,
);

function waitForRpc(timeout = 20_000) {
  return new Promise((resolve, reject) => {
    const deadline = Date.now() + timeout;
    const check = async () => {
      try {
        const response = await fetch(rpc, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }),
        });
        if (response.ok) return resolve();
      } catch {}
      if (Date.now() > deadline) return reject(new Error("anvil did not start"));
      setTimeout(check, 200);
    };
    void check();
  });
}

function waitFor(url, timeout = 20_000) {
  return new Promise((resolve, reject) => {
    const deadline = Date.now() + timeout;
    const check = async () => {
      try {
        const response = await fetch(url);
        if (response.ok) return resolve();
      } catch {}
      if (Date.now() > deadline) return reject(new Error(`timeout ${url}`));
      setTimeout(check, 200);
    };
    void check();
  });
}

const anvil = spawn("anvil", ["--chain-id", "1328", "--port", String(anvilPort), "--silent"], {
  stdio: "ignore",
});
let pwa;
let gateway;
try {
  await waitForRpc();
  const publisher = privateKeyToAccount(publisherKey);
  const chain = defineChain({
    id: 1328,
    name: "Anvil",
    nativeCurrency: { name: "Sei", symbol: "SEI", decimals: 18 },
    rpcUrls: { default: { http: [rpc] } },
  });
  const pub = createPublicClient({ chain, transport: http(rpc) });
  const wallet = createWalletClient({ account: publisher, chain, transport: http(rpc) });
  const artifact = JSON.parse(
    await readFile(new URL("../../contracts/out/MottoMarket.sol/MottoMarket.json", import.meta.url), "utf8"),
  );
  const deployHash = await wallet.deployContract({
    abi: artifact.abi,
    bytecode: artifact.bytecode.object,
  });
  const deployed = await pub.waitForTransactionReceipt({ hash: deployHash });
  const contract = deployed.contractAddress;
  if (!contract) throw new Error("deployment failed");

  const chapterIndex = 7;
  const manifest = await buildFreeManifest({
    publisher: publisher.address,
    chapterIndex,
    title: "The Free Chapter",
    content: `ar://${contentId}`,
    plaintext: svg,
    chainId: 1328,
    contract,
    account: publisher,
  });
  const manifestTx = keccak256(stringToHex("local-free-manifest"));
  const manifestId = Buffer.from(manifestTx.slice(2), "hex").toString("base64url");
  const publish = await wallet.writeContract({
    address: contract,
    abi: artifact.abi,
    functionName: "publishFreeChapter",
    args: [manifest.chapterId, BigInt(chapterIndex), manifestTx, manifestHash(manifest), manifest.contentHash],
  });
  await pub.waitForTransactionReceipt({ hash: publish });

  gateway = createServer((request, response) => {
    response.setHeader("Access-Control-Allow-Origin", "*");
    if (request.url === `/${manifestId}`) {
      response.setHeader("content-type", "application/json");
      response.end(JSON.stringify(manifest));
      return;
    }
    if (request.url === `/${contentId}`) {
      response.setHeader("content-type", "image/svg+xml");
      response.end(svg);
      return;
    }
    response.statusCode = 404;
    response.end("not found");
  });
  await new Promise((resolve) => gateway.listen(gatewayPort, "127.0.0.1", resolve));

  pwa = spawn("pnpm", ["--filter", "@motto/pwa", "dev", "--", "--host", "127.0.0.1"], {
    cwd: root,
    stdio: "ignore",
    env: {
      ...process.env,
      VITE_SEI_CHAIN_ID: "1328",
      VITE_SEI_RPC_URL: rpc,
      VITE_MOTTO_MARKET_ADDRESS: contract,
      VITE_ARWEAVE_GATEWAY: `http://127.0.0.1:${gatewayPort}`,
    },
  });
  await waitFor(`http://localhost:${pwaPort}/`);

  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  await page.goto(`http://localhost:${pwaPort}/chapter/${manifest.chapterId}`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "The Free Chapter" }).waitFor({ timeout: 15_000 });
  const image = page.locator(".reader-panel img");
  await image.waitFor({ timeout: 15_000 });
  const source = await image.getAttribute("src");
  if (!source?.startsWith("blob:")) throw new Error("free image did not render");
  await page.screenshot({ path: "/tmp/motto-pwa-free.png", fullPage: true });
  console.log(JSON.stringify({ chapterId: manifest.chapterId, contract, screenshot: "/tmp/motto-pwa-free.png" }));
  await browser.close();
} finally {
  pwa?.kill("SIGTERM");
  anvil.kill("SIGTERM");
  gateway?.close();
}
