import {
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
  base64UrlDecode,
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

async function main() {
  const key = process.env.SEI_TESTNET_PRIVATE_KEY as Hex | undefined;
  const contract = process.env.MOTTO_MARKET_ADDRESS as `0x${string}` | undefined;
  if (!key || !contract) throw new Error("SEI_TESTNET_PRIVATE_KEY and MOTTO_MARKET_ADDRESS are required");
  const chain = defineChain({
    id: 1328,
    name: "Sei Testnet",
    nativeCurrency: { name: "Sei", symbol: "SEI", decimals: 18 },
    rpcUrls: { default: { http: ["https://evm-rpc-testnet.sei-apis.com"] } },
  });
  const account = privateKeyToAccount(key);
  const transport = http("https://evm-rpc-testnet.sei-apis.com");
  const pub = createPublicClient({ chain, transport });
  const wallet = createWalletClient({ account, chain, transport });
  const price = parseEther("0.001");
  const chapterIndex = Math.floor(Date.now() / 1000);
  const plaintext = new TextEncoder().encode(`motto testnet e2e ${chapterIndex}`);
  const prepared = preparePaidContent({
    plaintext,
    chainId: 1328,
    contract,
    publisher: account.address,
    chapterIndex,
  });
  const hpke = await generateHpkeKeyPair();
  const manifest = await buildPaidManifest({
    publisher: account.address,
    chapterIndex,
    title: "Testnet E2E",
    price: price.toString(),
    content: "ar://testnet-e2e",
    prepared,
    agents: [{ address: account.address, hpkePublicKey: hpke.publicKey }],
    chainId: 1328,
    contract,
    account,
  });
  if (manifest.type !== "motto.chapter.paid") throw new Error("paid manifest required");
  const manifestTxId = keccak256(stringToHex(`manifest-${Date.now()}`));
  const publish = await wallet.writeContract({
    address: contract,
    abi: (await import("@motto/protocol")).mottoMarketAbi,
    functionName: "publishPaidChapter",
    args: [
      manifest.chapterId as Hex,
      BigInt(manifest.chapterIndex),
      manifestTxId,
      manifestHash(manifest),
      prepared.contentHash,
      prepared.plaintextHash,
      price,
      [account.address],
    ],
  });
  await pub.waitForTransactionReceipt({ hash: publish });
  process.stdout.write(`published ${publish}\n`);

  const buyerHpke = await generateHpkeKeyPair();
  const purchase = await wallet.writeContract({
    address: contract,
    abi: (await import("@motto/protocol")).mottoMarketAbi,
    functionName: "purchase",
    args: [manifest.chapterId as Hex, bytesToHex(buyerHpke.publicKey)],
    value: price,
  });
  await pub.waitForTransactionReceipt({ hash: purchase });
  process.stdout.write(`purchased ${purchase}\n`);

  const grant = unpackWrappedKey(base64UrlDecode(manifest.agents[0]!.keyGrant));
  const chapterKey = await openWithPrivateKey({
    privateKey: hpke.privateKey,
    enc: grant.enc,
    ciphertext: grant.ciphertext,
    info: grantInfo({ chainId: 1328, contract, chapterId: manifest.chapterId as Hex, agent: account.address }),
  });
  const wrapped = await sealToPublicKey({
    publicKey: buyerHpke.publicKey,
    plaintext: chapterKey,
    info: keywrapInfo({
      chainId: 1328,
      contract,
      chapterId: manifest.chapterId as Hex,
      buyer: account.address,
      buyerHpkePublicKey: buyerHpke.publicKey,
      manifestHash: manifestHash(manifest),
    }),
  });
  const release = await wallet.writeContract({
    address: contract,
    abi: (await import("@motto/protocol")).mottoMarketAbi,
    functionName: "releaseKey",
    args: [
      manifest.chapterId as Hex,
      account.address,
      bytesToHex(buyerHpke.publicKey),
      bytesToHex(packWrappedKey(wrapped.enc, wrapped.ciphertext)),
    ],
  });
  await pub.waitForTransactionReceipt({ hash: release });
  const record = (await pub.readContract({
    address: contract,
    abi: (await import("@motto/protocol")).mottoMarketAbi,
    functionName: "getPurchase",
    args: [manifest.chapterId as Hex, account.address],
  })) as { released: boolean };
  if (!record.released) throw new Error("testnet purchase not released");
  process.stdout.write(`testnet e2e passed; released ${release}\n`);
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
