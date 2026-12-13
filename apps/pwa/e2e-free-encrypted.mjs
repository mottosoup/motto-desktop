import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import {
  DEFAULT_FREE_PASSWORD,
  buildFreeManifest,
  manifestHash,
  prepareFreeContent,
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
const anvilPort = 8557;
const gatewayPort = 8790;
const pwaPort = 4321;
const rpc = `http://127.0.0.1:${anvilPort}`;
const publisherKey = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d";
const svg = new TextEncoder().encode(
  `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#17151c"/><text x="24" y="100" fill="#f7f4ee" font-size="32">Encrypted free</text></svg>`,
);

function waitForRpc(timeout = 20_000) {
  return new Promise((resolve, reject) => {
    const deadline = Date.now() + timeout;
    const check = async () => {
      try {
        const response = await fetch(rpc, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }) });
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

const anvil = spawn("anvil", ["--chain-id", "1328", "--port", String(anvilPort), "--silent"], { stdio: "ignore" });
let pwa;
let gateway;
try {
  await waitForRpc();
  const publisher = privateKeyToAccount(publisherKey);
  const chain = defineChain({ id: 1328, name: "Anvil", nativeCurrency: { name: "Sei", symbol: "SEI", decimals: 18 }, rpcUrls: { default: { http: [rpc] } } });
  const pub = createPublicClient({ chain, transport: http(rpc) });
  const wallet = createWalletClient({ account: publisher, chain, transport: http(rpc) });
  const artifact = JSON.parse(await readFile(new URL("../../contracts/out/MottoMarket.sol/MottoMarket.json", import.meta.url), "utf8"));
  const deployHash = await wallet.deployContract({ abi: artifact.abi, bytecode: artifact.bytecode.object });
  const deployed = await pub.waitForTransactionReceipt({ hash: deployHash });
  const contract = deployed.contractAddress;
  if (!contract) throw new Error("deployment failed");

  const gatewayFiles = new Map();
  async function publish(index, title, password, access, scope = "chapter", comicId = undefined) {
    const prepared = prepareFreeContent({ plaintext: svg, password, chainId: 1328, contract, publisher: publisher.address, chapterIndex: index });
    const contentId = `C${index}`.padEnd(43, "x");
    const manifest = await buildFreeManifest({
      publisher: publisher.address, chapterIndex: index, title, content: `ar://${contentId}`,
      prepared, access, passwordScope: scope, comicId, chainId: 1328, contract, account: publisher,
    });
    const manifestTx = keccak256(stringToHex(`encrypted-free-${index}`));
    const manifestId = Buffer.from(manifestTx.slice(2), "hex").toString("base64url");
    gatewayFiles.set(manifestId, JSON.stringify(manifest));
    gatewayFiles.set(contentId, prepared.ciphertext);
    const tx = await wallet.writeContract({
      address: contract, abi: artifact.abi, functionName: "publishFreeChapter",
      args: [manifest.chapterId, BigInt(index), manifestTx, manifestHash(manifest), prepared.contentHash],
    });
    await pub.waitForTransactionReceipt({ hash: tx });
    return { manifest, contentId };
  }
  const normal = await publish(1, "Encrypted Free", DEFAULT_FREE_PASSWORD, "default");
  const protectedChapter = await publish(2, "Password Free", "letmein", "password");
  const comicChapter = await publish(3, "Comic Password", "comic-pass", "password", "comic", "comic-a");

  gateway = createServer((request, response) => {
    response.setHeader("Access-Control-Allow-Origin", "*");
    const value = gatewayFiles.get(request.url?.slice(1) ?? "");
    if (typeof value === "string") {
      response.setHeader("content-type", "application/json");
      response.end(value);
      return;
    }
    if (value) {
      response.setHeader("content-type", "application/octet-stream");
      response.end(Buffer.from(value));
      return;
    }
    response.statusCode = 404;
    response.end("not found");
  });
  await new Promise((resolve) => gateway.listen(gatewayPort, "127.0.0.1", resolve));

  pwa = spawn("pnpm", ["--filter", "@motto/pwa", "dev", "--", "--host", "127.0.0.1"], {
    cwd: root, stdio: "ignore",
    env: { ...process.env, VITE_SEI_CHAIN_ID: "1328", VITE_SEI_RPC_URL: rpc, VITE_MOTTO_MARKET_ADDRESS: contract, VITE_ARWEAVE_GATEWAY: `http://127.0.0.1:${gatewayPort}` },
  });
  await waitFor(`http://localhost:${pwaPort}/`);

  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`http://localhost:${pwaPort}/chapter/${normal.manifest.chapterId}`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Encrypted Free" }).waitFor({ timeout: 15_000 });
  await page.locator(".reader-panel img").waitFor({ timeout: 15_000 });
  const defaultSrc = await page.locator(".reader-panel img").getAttribute("src");
  if (!defaultSrc?.startsWith("blob:")) throw new Error("default encrypted chapter did not render");
  await page.screenshot({ path: "/tmp/motto-pwa-encrypted-default.png", fullPage: true });

  await page.goto(`http://localhost:${pwaPort}/chapter/${protectedChapter.manifest.chapterId}`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Password protected" }).waitFor({ timeout: 15_000 });
  await page.screenshot({ path: "/tmp/motto-pwa-encrypted-gate.png", fullPage: true });
  await page.getByLabel("Password").fill("wrong-password");
  await page.getByRole("button", { name: "Unlock" }).click();
  await page.getByText("Incorrect password").waitFor({ timeout: 10_000 });
  await page.getByLabel("Password").fill("letmein");
  await page.getByRole("button", { name: "Unlock" }).click();
  await page.locator(".reader-panel img").waitFor({ timeout: 15_000 });
  const protectedSrc = await page.locator(".reader-panel img").getAttribute("src");
  if (!protectedSrc?.startsWith("blob:")) throw new Error("password chapter did not render");
  await page.screenshot({ path: "/tmp/motto-pwa-encrypted-password.png", fullPage: true });

  await page.goto(`http://localhost:${pwaPort}/chapter/${comicChapter.manifest.chapterId}`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Password protected" }).waitFor({ timeout: 15_000 });
  await page.getByLabel("Password").fill("comic-pass");
  await page.getByRole("button", { name: "Unlock" }).click();
  await page.locator(".reader-panel img").waitFor({ timeout: 15_000 });
  await page.goto(`http://localhost:${pwaPort}/chapter/${comicChapter.manifest.chapterId}`, { waitUntil: "domcontentloaded" });
  await page.locator(".reader-panel img").waitFor({ timeout: 15_000 });
  const comicSrc = await page.locator(".reader-panel img").getAttribute("src");
  if (!comicSrc?.startsWith("blob:")) throw new Error("comic password cache did not unlock");
  await page.screenshot({ path: "/tmp/motto-pwa-encrypted-comic.png", fullPage: true });
  console.log(JSON.stringify({ normal: normal.manifest.chapterId, protected: protectedChapter.manifest.chapterId, comic: comicChapter.manifest.chapterId, errors }));
  await browser.close();
} finally {
  pwa?.kill("SIGTERM");
  anvil.kill("SIGTERM");
  gateway?.close();
}
