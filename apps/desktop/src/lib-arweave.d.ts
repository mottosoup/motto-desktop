declare module "arweave" {
  interface Arweave {
    createTransaction(input: { data: string | Uint8Array }): Promise<Transaction>;
    transactions: {
      sign(transaction: Transaction, jwk: JWKInterface): Promise<void>;
    };
    wallets: {
      jwkToAddress(jwk: JWKInterface): Promise<string>;
    };
  }

  interface Transaction {
    id: string;
    toJSON(): unknown;
  }

  interface JWKInterface {
    kty: string;
    n?: string;
    e?: string;
    d?: string;
    p?: string;
    q?: string;
    dp?: string;
    dq?: string;
    qi?: string;
    [key: string]: unknown;
  }

  const Arweave: {
    init(options: { host: string; port: string | number; protocol: string }): Arweave;
  };

  export default Arweave;
  export type { JWKInterface, Transaction, Arweave };
}
