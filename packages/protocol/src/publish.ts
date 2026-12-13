import { base64UrlDecode, base64UrlEncode } from "./encoding.js";
import { computeChapterId } from "./chapter.js";
import { contentAd, grantInfo } from "./context.js";
import {
  encryptContent,
  packWrappedKey,
  randomChapterKey,
  sealToPublicKey,
} from "./hpke.js";
import { signManifest } from "./manifest.js";
import type { PreparedFreeContent } from "./free.js";
import type {
  AgentDescriptor,
  ChapterManifest,
  ChapterManifestPayload,
  FreeAccess,
  PasswordScope,
} from "./types.js";
import { sha256, type Address, type Hex, type LocalAccount } from "viem";

export type PaidChapterContent = {
  key: Uint8Array;
  ciphertext: Uint8Array;
  contentHash: Hex;
  plaintextHash: Hex;
};

export type SelectedAgent = {
  address: Address;
  hpkePublicKey: Uint8Array;
};

export function preparePaidContent(input: {
  plaintext: Uint8Array;
  chainId: number;
  contract: Address;
  publisher: Address;
  chapterIndex: number;
}): PaidChapterContent {
  const plaintextHash = sha256(input.plaintext);
  const ad = contentAd({
    chainId: input.chainId,
    contract: input.contract,
    publisher: input.publisher,
    chapterIndex: input.chapterIndex,
    plaintextHash,
  });
  const key = randomChapterKey();
  const ciphertext = encryptContent({ plaintext: input.plaintext, key, ad });
  return {
    key,
    ciphertext,
    contentHash: sha256(ciphertext),
    plaintextHash,
  };
}

export async function buildPaidManifest(input: {
  publisher: Address;
  chapterIndex: number;
  title: string;
  price: string;
  content: string;
  prepared: PaidChapterContent;
  agents: SelectedAgent[];
  chainId: number;
  contract: Address;
  account: LocalAccount;
}): Promise<ChapterManifest> {
  if (input.agents.length === 0 || input.agents.length > 10) throw new Error("agent count");
  const chapterId = computeChapterId({
    chainId: input.chainId,
    contract: input.contract,
    publisher: input.publisher,
    contentHash: input.prepared.contentHash,
    chapterIndex: input.chapterIndex,
  });
  const grants = await Promise.all(
    input.agents.map(async (agent) => {
      const sealed = await sealToPublicKey({
        publicKey: agent.hpkePublicKey,
        plaintext: input.prepared.key,
        info: grantInfo({
          chainId: input.chainId,
          contract: input.contract,
          chapterId,
          agent: agent.address,
        }),
      });
      return {
        address: agent.address,
        hpkePublicKey: base64UrlEncode(agent.hpkePublicKey),
        keyGrant: base64UrlEncode(packWrappedKey(sealed.enc, sealed.ciphertext)),
      };
    }),
  );
  const payload: ChapterManifestPayload = {
    version: 1,
    type: "motto.chapter.paid",
    publisher: input.publisher,
    chapterId,
    chapterIndex: input.chapterIndex,
    title: input.title,
    price: input.price,
    content: input.content,
    contentHash: input.prepared.contentHash,
    plaintextHash: input.prepared.plaintextHash,
    agents: grants,
  };
  return signManifest(input.account, payload);
}

export async function buildFreeManifest(input: {
  publisher: Address;
  chapterIndex: number;
  title: string;
  content: string;
  plaintext?: Uint8Array;
  prepared?: PreparedFreeContent;
  access?: FreeAccess | undefined;
  passwordScope?: PasswordScope | undefined;
  comicId?: string | undefined;
  chainId: number;
  contract: Address;
  account: LocalAccount;
}): Promise<ChapterManifest> {
  if (input.access === "password" && input.passwordScope === "comic" && !input.comicId) {
    throw new Error("comic password scope requires a comic id");
  }
  const contentHash = input.prepared?.contentHash ?? (input.plaintext ? sha256(input.plaintext) : undefined);
  if (!contentHash) throw new Error("chapter content missing");
  const chapterId = computeChapterId({
    chainId: input.chainId,
    contract: input.contract,
    publisher: input.publisher,
    contentHash,
    chapterIndex: input.chapterIndex,
  });
  if (input.prepared) {
    const payload: ChapterManifestPayload = {
      version: 1,
      type: "motto.chapter.free",
      publisher: input.publisher,
      chapterId,
      chapterIndex: input.chapterIndex,
      title: input.title,
      price: "0",
      content: input.content,
      contentHash,
      plaintextHash: input.prepared.plaintextHash,
      encryption: "xchacha20poly1305",
      salt: input.prepared.salt,
      iterations: input.prepared.iterations,
      access: input.access ?? "default",
      ...(input.passwordScope ? { passwordScope: input.passwordScope } : {}),
      ...(input.comicId ? { comicId: input.comicId } : {}),
    };
    return signManifest(input.account, payload);
  }
  const payload: ChapterManifestPayload = {
    version: 1,
    type: "motto.chapter.free",
    publisher: input.publisher,
    chapterId,
    chapterIndex: input.chapterIndex,
    title: input.title,
    price: "0",
    content: input.content,
    contentHash,
  };
  return signManifest(input.account, payload);
}

export function selectedAgents(descriptors: AgentDescriptor[]): SelectedAgent[] {
  return descriptors.map((descriptor) => ({
    address: descriptor.address as Address,
    hpkePublicKey: base64UrlDecode(descriptor.hpkePublicKey),
  }));
}

