import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import {
  buildPaidManifest,
  contentMime,
  generateHpkeKeyPair,
  grantInfo,
  keywrapInfo,
  manifestHash,
  openWithPrivateKey,
  packWrappedKey,
  preparePaidContent,
  sealToPublicKey,
  unpackWrappedKey,
} from "@motto/protocol";
import {
  bytesToHex,
  createPublicClient,
  createWalletClient,
  defineChain,
  http,
  hexToBytes,
  keccak256,
  parseEther,
  stringToHex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";

const root = new URL("../..", import.meta.url).pathname;
const anvilPort = 8556;
const gatewayPort = 8789;
const pwaPort = 4321;
const rpc = `http://127.0.0.1:${anvilPort}`;
const publisherKey = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d";
const agentKey = "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a";
const buyerKey = "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6";
const contentId = "B".repeat(43);
const svg = new TextEncoder().encode(
  `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#17151c"/><text x="20" y="100" fill="#f7f4ee" font-size="26">Motto paid chapter</text></svg>`,
);

function waitForRpc() {
  return new Promise((resolve, reject) => {
    const deadline = Date.now() + 20_000;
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
  const agent = privateKeyToAccount(agentKey);
  const buyer = privateKeyToAccount(buyerKey);
  const chain = defineChain({
    id: 1328,
    name: "Anvil",
    nativeCurrency: { name: "Sei", symbol: "SEI", decimals: 18 },
    rpcUrls: { default: { http: [rpc] } },
  });
  const pub = createPublicClient({ chain, transport: http(rpc) });
  const publisherWallet = createWalletClient({ account: publisher, chain, transport: http(rpc) });
  const agentWallet = createWalletClient({ account: agent, chain, transport: http(rpc) });
  const artifact = JSON.parse(
    await readFile(new URL("../../contracts/out/MottoMarket.sol/MottoMarket.json", import.meta.url), "utf8"),
  );
  const deployHash = await publisherWallet.deployContract({
    abi: artifact.abi,
    bytecode: artifact.bytecode.object,
  });
  const deployed = await pub.waitForTransactionReceipt({ hash: deployHash });
  const contract = deployed.contractAddress;
  if (!contract) throw new Error("deployment failed");

  const price = parseEther("0.01");
  const chapterIndex = 11;
  const prepared = preparePaidContent({
    plaintext: svg,
    chainId: 1328,
    contract,
    publisher: publisher.address,
    chapterIndex,
  });
  const agentHpke = await generateHpkeKeyPair();
  const manifest = await buildPaidManifest({
    publisher: publisher.address,
    chapterIndex,
    title: "The Paid Chapter",
    price: price.toString(),
    content: `ar://${contentId}`,
    prepared,
    agents: [{ address: agent.address, hpkePublicKey: agentHpke.publicKey }],
    chainId: 1328,
    contract,
    account: publisher,
  });
  if (manifest.type !== "motto.chapter.paid") throw new Error("paid manifest required");
  const manifestTx = keccak256(stringToHex("local-paid-manifest"));
  const manifestId = Buffer.from(manifestTx.slice(2), "hex").toString("base64url");
  const publish = await publisherWallet.writeContract({
    address: contract,
    abi: artifact.abi,
    functionName: "publishPaidChapter",
    args: [
      manifest.chapterId,
      BigInt(chapterIndex),
      manifestTx,
      manifestHash(manifest),
      prepared.contentHash,
      prepared.plaintextHash,
      price,
      [agent.address],
    ],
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
      response.setHeader("content-type", "application/octet-stream");
      response.end(prepared.ciphertext);
      return;
    }
    response.statusCode = 404;
    response.end("not found");
  });
  await new Promise((resolve) => gateway.listen(gatewayPort, "127.0.0.1", resolve));

  pwa = spawn("pnpm", ["--filter", "@motto/pwa", "dev"], {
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
  page.on("pageerror", (error) => console.error("PAGEERROR", error.message));
  page.on("console", (message) => { if (message.type() === "error") console.error("CONSOLE", message.text()); });
  await page.addInitScript(
    ({ rpcUrl, buyerAddress }) => {
      let accounts = [buyerAddress];
      const provider = {
        isMetaMask: true,
        async request({ method, params }) {
          if (method === "eth_requestAccounts" || method === "eth_accounts") return accounts;
          if (method === "eth_chainId") return "0x530";
          if (method === "net_version") return "1328";
          if (method === "wallet_switchEthereumChain" || method === "wallet_addEthereumChain") return null;
          const response = await fetch(rpcUrl, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ jsonrpc: "2.0", id: Date.now(), method, params: params ?? [] }),
          });
          const value = await response.json();
          if (value.error) throw new Error(value.error.message);
          return value.result;
        },
        on() {},
        removeListener() {},
        removeAllListeners() {},
      };
      Object.defineProperty(window, "ethereum", { value: provider, configurable: true });
    },
    { rpcUrl: rpc, buyerAddress: buyer.address },
  );
  await page.goto(`http://localhost:${pwaPort}/chapter/${manifest.chapterId}`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "The Paid Chapter" }).waitFor({ timeout: 15_000 });
  await page.locator(".wallet-chip").first().click();
  await page.waitForFunction(() => Boolean(document.querySelector(".wallet-chip")?.textContent?.includes("…")));
  await page.getByRole("button", { name: /Buy chapter/ }).click();
  await page.waitForFunction(() => {
    const button = [...document.querySelectorAll("button")].find((entry) => entry.textContent?.startsWith("Pay "));
    return button instanceof HTMLButtonElement && !button.disabled;
  });
  await page.getByRole("button", { name: /Pay .* SEI/ }).click();

  const buyerHpke = await (async () => {
    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline) {
      const record = await pub.readContract({
        address: contract,
        abi: artifact.abi,
        functionName: "getPurchase",
        args: [manifest.chapterId, buyer.address],
      });
      if (record.exists) return record.buyerHpkePublicKey;
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
    console.error("BODY", (await page.locator("body").innerText()).slice(0, 2000));
    await page.screenshot({ path: "/tmp/motto-paid-failure.png", fullPage: true });
    throw new Error("purchase was not created");
  })();

  const sealedGrant = unpackWrappedKey(
    (await import("@motto/protocol")).base64UrlDecode(manifest.agents[0].keyGrant),
  );
  const chapterKey = await openWithPrivateKey({
    privateKey: agentHpke.privateKey,
    enc: sealedGrant.enc,
    ciphertext: sealedGrant.ciphertext,
    info: grantInfo({ chainId: 1328, contract, chapterId: manifest.chapterId, agent: agent.address }),
  });
  const wrapped = await sealToPublicKey({
    publicKey: hexToBytes(buyerHpke),
    plaintext: chapterKey,
    info: keywrapInfo({
      chainId: 1328,
      contract,
      chapterId: manifest.chapterId,
      buyer: buyer.address,
      buyerHpkePublicKey: hexToBytes(buyerHpke),
      manifestHash: manifestHash(manifest),
    }),
  });
  const release = await agentWallet.writeContract({
    address: contract,
    abi: artifact.abi,
    functionName: "releaseKey",
    args: [manifest.chapterId, buyer.address, buyerHpke, bytesToHex(packWrappedKey(wrapped.enc, wrapped.ciphertext))],
  });
  await pub.waitForTransactionReceipt({ hash: release });

  const image = page.locator(".reader-panel img");
  await image.waitFor({ timeout: 20_000 });
  const source = await image.getAttribute("src");
  if (!source?.startsWith("blob:")) throw new Error("paid image did not render");
  await page.screenshot({ path: "/tmp/motto-pwa-paid.png", fullPage: true });

  await page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase("motto");
    request.onsuccess = () => resolve(undefined);
    request.onerror = () => reject(request.error);
  }));
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "The Paid Chapter" }).waitFor({ timeout: 15_000 });
  await page.locator(".wallet-chip").first().click();
  await page.waitForFunction(() => Boolean(document.querySelector(".wallet-chip")?.textContent?.includes("…")));
  await page.getByText("Key not on this device").waitFor({ timeout: 15_000 });
  await page.getByRole("button", { name: "Recover access" }).click();

  const pending = await (async () => {
    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline) {
      const record = await pub.readContract({
        address: contract,
        abi: artifact.abi,
        functionName: "getPurchase",
        args: [manifest.chapterId, buyer.address],
      });
      if (record.rewrapPending) return record.pendingRewrapKey;
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
    throw new Error("rewrap was not requested");
  })();

  const rewrapped = await sealToPublicKey({
    publicKey: hexToBytes(pending),
    plaintext: chapterKey,
    info: keywrapInfo({
      chainId: 1328,
      contract,
      chapterId: manifest.chapterId,
      buyer: buyer.address,
      buyerHpkePublicKey: hexToBytes(pending),
      manifestHash: manifestHash(manifest),
    }),
  });
  const fulfill = await agentWallet.writeContract({
    address: contract,
    abi: artifact.abi,
    functionName: "fulfillRewrap",
    args: [manifest.chapterId, buyer.address, pending, bytesToHex(packWrappedKey(rewrapped.enc, rewrapped.ciphertext))],
  });
  await pub.waitForTransactionReceipt({ hash: fulfill });
  await page.locator(".reader-panel img").waitFor({ timeout: 30_000 });
  await page.screenshot({ path: "/tmp/motto-pwa-rewrap.png", fullPage: true });

  await page.evaluate(async () => {
    localStorage.clear();
    await new Promise((resolve, reject) => {
      const request = indexedDB.deleteDatabase("motto");
      request.onsuccess = () => resolve(undefined);
      request.onerror = () => reject(request.error);
    });
  });
  await page.goto(`http://localhost:${pwaPort}/profile`, { waitUntil: "domcontentloaded" });
  await page.locator(".wallet-chip").first().click();
  await page.waitForFunction(() => Boolean(document.querySelector(".wallet-chip")?.textContent?.includes("…")));
  await page.getByRole("button", { name: /Restore purchases/ }).click();
  await page.getByText(/Restored 1 purchase/).waitFor({ timeout: 60_000 });
  await page.goto(`http://localhost:${pwaPort}/library`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "The Paid Chapter" }).waitFor({ timeout: 15_000 });
  await page.screenshot({ path: "/tmp/motto-pwa-restore.png", fullPage: true });
  console.log(JSON.stringify({
    chapterId: manifest.chapterId,
    contract,
    rewrapScreenshot: "/tmp/motto-pwa-rewrap.png",
    restoreScreenshot: "/tmp/motto-pwa-restore.png",
  }));
  await browser.close();
} finally {
  pwa?.kill("SIGTERM");
  anvil.kill("SIGTERM");
  gateway?.close();
}
