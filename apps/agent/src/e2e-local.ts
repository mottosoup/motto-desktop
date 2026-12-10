import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import {
  base64UrlDecode,
  buildPaidManifest,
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
  keccak256,
  parseEther,
  stringToHex,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";

const publisherKey = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d" as const;
const agentKey = "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a" as const;
const buyerKey = "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6" as const;
const port = 8547;
const rpc = `http://127.0.0.1:${port}`;

function waitForRpc(): Promise<void> {
  return new Promise((resolve, reject) => {
    const deadline = Date.now() + 15_000;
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
      setTimeout(check, 150);
    };
    void check();
  });
}

async function main() {
  const anvil = spawn(process.env.ANVIL_BIN ?? "anvil", ["--chain-id", "1328", "--port", String(port), "--silent"], {
    stdio: "ignore",
  });
  try {
    await waitForRpc();
    const artifact = JSON.parse(
      await readFile(
        fileURLToPath(new URL("../../../contracts/out/MottoMarket.sol/MottoMarket.json", import.meta.url)),
        "utf8",
      ),
    ) as { abi: unknown; bytecode: { object: Hex } };
    const chain = defineChain({
      id: 1328,
      name: "Anvil",
      nativeCurrency: { name: "Sei", symbol: "SEI", decimals: 18 },
      rpcUrls: { default: { http: [rpc] } },
    });
    const publisher = privateKeyToAccount(publisherKey);
    const agent = privateKeyToAccount(agentKey);
    const buyer = privateKeyToAccount(buyerKey);
    const pub = createPublicClient({ chain, transport: http(rpc) });
    const publisherWallet = createWalletClient({ account: publisher, chain, transport: http(rpc) });
    const agentWallet = createWalletClient({ account: agent, chain, transport: http(rpc) });
    const buyerWallet = createWalletClient({ account: buyer, chain, transport: http(rpc) });
    const deployHash = await publisherWallet.deployContract({
      abi: artifact.abi as never,
      bytecode: artifact.bytecode.object,
    });
    const deployed = await pub.waitForTransactionReceipt({ hash: deployHash });
    if (!deployed.contractAddress) throw new Error("deployment failed");
    const contract = deployed.contractAddress;
    const price = parseEther("1");
    const plaintext = new TextEncoder().encode("motto local e2e page");
    const prepared = preparePaidContent({
      plaintext,
      chainId: 1328,
      contract,
      publisher: publisher.address,
      chapterIndex: 1,
    });
    const agentHpke = await generateHpkeKeyPair();
    const manifest = await buildPaidManifest({
      publisher: publisher.address,
      chapterIndex: 1,
      title: "Local E2E",
      price: price.toString(),
      content: "ar://local",
      prepared,
      agents: [{ address: agent.address, hpkePublicKey: agentHpke.publicKey }],
      chainId: 1328,
      contract,
      account: publisher,
    });
    const manifestTxId = keccak256(stringToHex("manifest"));
    const publishHash = await publisherWallet.writeContract({
      address: contract,
      abi: artifact.abi as never,
      functionName: "publishPaidChapter",
      args: [
        manifest.chapterId as Hex,
        1n,
        manifestTxId,
        manifestHash(manifest),
        prepared.contentHash,
        prepared.plaintextHash,
        price,
        [agent.address],
      ],
    });
    await pub.waitForTransactionReceipt({ hash: publishHash });

    const buyerHpke = await generateHpkeKeyPair();
    const purchaseHash = await buyerWallet.writeContract({
      address: contract,
      abi: artifact.abi as never,
      functionName: "purchase",
      args: [manifest.chapterId as Hex, bytesToHex(buyerHpke.publicKey)],
      value: price,
    });
    await pub.waitForTransactionReceipt({ hash: purchaseHash });

    if (manifest.type !== "motto.chapter.paid") throw new Error("expected paid manifest");
    const grant = manifest.agents[0]!;
    const sealedGrant = unpackWrappedKey(base64UrlDecode(grant.keyGrant));
    const chapterKey = await openWithPrivateKey({
      privateKey: agentHpke.privateKey,
      enc: sealedGrant.enc,
      ciphertext: sealedGrant.ciphertext,
      info: grantInfo({ chainId: 1328, contract, chapterId: manifest.chapterId as Hex, agent: agent.address }),
    });
    const wrapped = await sealToPublicKey({
      publicKey: buyerHpke.publicKey,
      plaintext: chapterKey,
      info: keywrapInfo({
        chainId: 1328,
        contract,
        chapterId: manifest.chapterId as Hex,
        buyer: buyer.address,
        buyerHpkePublicKey: buyerHpke.publicKey,
        manifestHash: manifestHash(manifest),
      }),
    });
    const releaseHash = await agentWallet.writeContract({
      address: contract,
      abi: artifact.abi as never,
      functionName: "releaseKey",
      args: [
        manifest.chapterId as Hex,
        buyer.address,
        bytesToHex(buyerHpke.publicKey),
        bytesToHex(packWrappedKey(wrapped.enc, wrapped.ciphertext)),
      ],
    });
    await pub.waitForTransactionReceipt({ hash: releaseHash });

    const purchase = (await pub.readContract({
      address: contract,
      abi: artifact.abi as never,
      functionName: "getPurchase",
      args: [manifest.chapterId as Hex, buyer.address],
    })) as { released: boolean };
    const entitled = (await pub.readContract({
      address: contract,
      abi: artifact.abi as never,
      functionName: "entitlement",
      args: [manifest.chapterId as Hex, buyer.address],
    })) as boolean;
    if (!purchase.released || !entitled) throw new Error("purchase was not released");
    process.stdout.write(`local e2e passed on ${contract}\n`);
  } finally {
    anvil.kill("SIGTERM");
  }
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
