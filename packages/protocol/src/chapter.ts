import {
  encodeAbiParameters,
  keccak256,
  type Address,
  type Hex,
} from "viem";

export function computeChapterId(input: {
  chainId: number;
  contract: Address;
  publisher: Address;
  contentHash: Hex;
  chapterIndex: number;
}): Hex {
  return keccak256(
    encodeAbiParameters(
      [
        { type: "uint256" },
        { type: "address" },
        { type: "address" },
        { type: "bytes32" },
        { type: "uint64" },
      ],
      [
        BigInt(input.chainId),
        input.contract,
        input.publisher,
        input.contentHash,
        BigInt(input.chapterIndex),
      ],
    ),
  );
}
