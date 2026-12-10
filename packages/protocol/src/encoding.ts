import { base64urlnopad } from "@scure/base";

export function base64UrlEncode(bytes: Uint8Array): string {
  return base64urlnopad.encode(bytes);
}

export function base64UrlDecode(value: string): Uint8Array {
  return base64urlnopad.decode(value);
}

export function concatBytes(...chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

export function randomBytes(length: number): Uint8Array {
  const out = new Uint8Array(length);
  crypto.getRandomValues(out);
  return out;
}

export function assertBytes(value: Uint8Array, length: number, name: string): void {
  if (value.length !== length) {
    throw new Error(`${name} must be ${length} bytes`);
  }
}
