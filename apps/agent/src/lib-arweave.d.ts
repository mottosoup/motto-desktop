declare module "arweave" {
  interface Arweave {
    createTransaction(input: { data: string | Uint8Array }): Promise<Transaction>;
    transactions: { sign(transaction: Transaction, jwk: JWKInterface): Promise<void> };
  }
  interface Transaction {
    id: string;
    toJSON(): unknown;
  }
  interface JWKInterface {
    kty: string;
    [key: string]: unknown;
  }
  const Arweave: {
    init(options: { host: string; port: string | number; protocol: string }): Arweave;
  };
  export default Arweave;
  export type { JWKInterface, Transaction, Arweave };
}
