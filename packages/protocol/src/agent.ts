import { keccak256, toBytes, verifyMessage, type Hex, type LocalAccount } from "viem";
import { canonicalJson } from "./manifest.js";
import { AgentDescriptorSchema, type AgentDescriptor } from "./types.js";

export type AgentDescriptorPayload = Omit<AgentDescriptor, "signature">;

export function agentDescriptorHash(descriptor: AgentDescriptor | AgentDescriptorPayload): Hex {
  const payload = "signature" in descriptor ? (({ signature: _signature, ...rest }) => rest)(descriptor) : descriptor;
  return keccak256(toBytes(canonicalJson(payload)));
}

export async function signAgentDescriptor(
  account: LocalAccount,
  payload: AgentDescriptorPayload,
): Promise<AgentDescriptor> {
  const signature = await account.signMessage({ message: { raw: agentDescriptorHash(payload) } });
  return { ...payload, signature } as AgentDescriptor;
}

export async function verifyAgentDescriptor(descriptor: AgentDescriptor): Promise<boolean> {
  const parsed = AgentDescriptorSchema.parse(descriptor);
  return verifyMessage({
    address: parsed.address as `0x${string}`,
    message: { raw: agentDescriptorHash(parsed) },
    signature: parsed.signature as `0x${string}`,
  });
}
