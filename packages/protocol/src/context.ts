import {
  encodeAbiParameters,
  hexToBytes,
  keccak256,
  stringToHex,
  type Address,
  type Hex,
} from "viem";

const KEYWRAP_DOMAIN = keccak256(stringToHex("motto.v1.keywrap"));
const GRANT_DOMAIN = keccak256(stringToHex("motto.v1.grant"));
const CONTENT_DOMAIN = keccak256(stringToHex("motto.v1.content"));

export type KeywrapContext = {
  chainId: number;
  contract: Address;
  chapterId: Hex;
  buyer: Address;
  buyerHpkePublicKey: Uint8Array;
  manifestHash: Hex;
};

export type GrantContext = {
  chainId: number;
  contract: Address;
  chapterId: Hex;
  agent: Address;
};

export type ContentContext = {
  chainId: number;
  contract: Address;
  publisher: Address;
  chapterIndex: number;
  plaintextHash: Hex;
};

export function keywrapInfo(context: KeywrapContext): Uint8Array {
  const encoded = encodeAbiParameters(
    [
      { type: "bytes32" },
      { type: "uint256" },
      { type: "address" },
      { type: "bytes32" },
      { type: "address" },
      { type: "bytes32" },
      { type: "bytes32" },
    ],
    [
      KEYWRAP_DOMAIN,
      BigInt(context.chainId),
      context.contract,
      context.chapterId,
      context.buyer,
      keccak256(context.buyerHpkePublicKey),
      context.manifestHash,
    ],
  );
  return hexToBytes(encoded);
}

export function grantInfo(context: GrantContext): Uint8Array {
  const encoded = encodeAbiParameters(
    [
      { type: "bytes32" },
      { type: "uint256" },
      { type: "address" },
      { type: "bytes32" },
      { type: "address" },
    ],
    [
      GRANT_DOMAIN,
      BigInt(context.chainId),
      context.contract,
      context.chapterId,
      context.agent,
    ],
  );
  return hexToBytes(encoded);
}

export function contentAd(context: ContentContext): Uint8Array {
  const encoded = encodeAbiParameters(
    [
      { type: "bytes32" },
      { type: "uint256" },
      { type: "address" },
      { type: "address" },
      { type: "uint64" },
      { type: "bytes32" },
    ],
    [
      CONTENT_DOMAIN,
      BigInt(context.chainId),
      context.contract,
      context.publisher,
      BigInt(context.chapterIndex),
      context.plaintextHash,
    ],
  );
  return hexToBytes(encoded);
}
