import type { Address } from "viem";
import { mottoMarketAbi } from "./abi.js";

export { mottoMarketAbi };

export type MottoMarketDeployment = {
  address: Address;
  chainId: number;
  abi: typeof mottoMarketAbi;
};

export function mottoMarketDeployment(address: Address, chainId: number): MottoMarketDeployment {
  return { address, chainId, abi: mottoMarketAbi };
}
