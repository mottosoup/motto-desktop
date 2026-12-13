import { buildFreeManifest, manifestHash } from "@motto/protocol";
import { createPublicClient, createWalletClient, defineChain, http, keccak256, stringToHex, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { mkdir, writeFile } from "node:fs/promises";

const key = process.env.SEI_TESTNET_PRIVATE_KEY;
const contract = (process.env.MOTTO_MARKET_ADDRESS ?? "0xbf34d40781928DE9f92AcCB6171Fd1B6E04bb999") as `0x${string}`;
if (!key) throw new Error("SEI_TESTNET_PRIVATE_KEY required");
const account = privateKeyToAccount(key as `0x${string}`);
const chain = defineChain({
  id: 1328,
  name: "Sei Testnet",
  nativeCurrency: { name: "Sei", symbol: "SEI", decimals: 18 },
  rpcUrls: { default: { http: ["https://evm-rpc-testnet.sei-apis.com"] } },
});
const transport = http("https://evm-rpc-testnet.sei-apis.com");
const pub = createPublicClient({ chain, transport });
const wallet = createWalletClient({ account, chain, transport });
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="675"><rect width="1200" height="675" fill="#17151c"/><text x="90" y="300" fill="#f7f4ee" font-size="74" font-family="Georgia">Motto demo chapter</text><text x="92" y="390" fill="#b9b0c2" font-size="30" font-family="Georgia">Hosted on Sei testnet · free preview</text></svg>`;
const bytes = new TextEncoder().encode(svg);
const chapterIndex = 1;
const manifest = await buildFreeManifest({
  publisher: account.address,
  chapterIndex,
  title: "Motto demo chapter",
  content: "ar://C".padEnd(43, "C"),
  plaintext: bytes,
  chainId: 1328,
  contract,
  account,
});
const manifestTx = keccak256(stringToHex("motto-demo-manifest-v1"));
const hash = await wallet.writeContract({
  address: contract,
  abi: (await import("@motto/protocol")).mottoMarketAbi,
  functionName: "publishFreeChapter",
  args: [manifest.chapterId as Hex, BigInt(chapterIndex), manifestTx, manifestHash(manifest), manifest.contentHash as Hex],
});
await pub.waitForTransactionReceipt({ hash });
const output = {
  chapterId: manifest.chapterId,
  manifestTx,
  manifestId: Buffer.from(manifestTx.slice(2), "hex").toString("base64url"),
  contentId: "C".repeat(43),
  manifest,
  svg,
  publishTx: hash,
  contract,
};
await mkdir("/tmp/motto-demo", { recursive: true });
await writeFile("/tmp/motto-demo/demo.json", JSON.stringify(output, null, 2));
console.log(JSON.stringify({ chapterId: manifest.chapterId, manifestId: output.manifestId, contentId: output.contentId, publishTx: hash, contract }));
