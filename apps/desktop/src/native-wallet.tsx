import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { createWalletClient, type Address, type WalletClient } from "viem";
import { privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import type { JWKInterface } from "arweave";
import {
  createVault,
  exportVault,
  importVault,
  loadVaultRecord,
  parseVaultBackup,
  unlockVault,
  type EncryptedVault,
  type VaultData,
} from "./vault.js";
import { sei, torTransport } from "./wallet.js";

type NativeWallet = {
  record: EncryptedVault | undefined;
  data: VaultData | undefined;
  address: Address | undefined;
  arweaveAddress: string | undefined;
  arweaveJwk: JWKInterface | undefined;
  account: PrivateKeyAccount | undefined;
  walletClient: WalletClient | undefined;
  unlocked: boolean;
  busy: boolean;
  booted: boolean;
  error: string;
  create: (passphrase: string, arweaveJwk?: JWKInterface) => Promise<void>;
  unlock: (passphrase: string) => Promise<void>;
  lock: () => void;
  importBackup: (value: string, passphrase: string) => Promise<void>;
  exportBackup: () => string;
  clearError: () => void;
};

const WalletContext = createContext<NativeWallet | undefined>(undefined);

export function NativeWalletProvider({ children }: { children: ReactNode }) {
  const [record, setRecord] = useState<EncryptedVault | undefined>();
  const [data, setData] = useState<VaultData | undefined>();
  const [busy, setBusy] = useState(false);
  const [booted, setBooted] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    void loadVaultRecord().then(setRecord).catch(() => undefined).finally(() => setBooted(true));
  }, []);

  const account = useMemo(
    () => (data ? privateKeyToAccount(data.seiPrivateKey) : undefined),
    [data],
  );

  const walletClient = useMemo(() => {
    if (!account) return undefined;
    return createWalletClient({ account, chain: sei, transport: torTransport });
  }, [account]);

  const create = useCallback(async (passphrase: string, arweaveJwk?: JWKInterface) => {
    setBusy(true);
    setError("");
    try {
      const created = await createVault(passphrase, arweaveJwk);
      setRecord(created.record);
      setData(created.data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create wallet.");
      throw cause;
    } finally {
      setBusy(false);
    }
  }, []);

  const unlock = useCallback(async (passphrase: string) => {
    if (!record) return;
    setBusy(true);
    setError("");
    try {
      setData(await unlockVault(record, passphrase));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not unlock wallet.");
      throw cause;
    } finally {
      setBusy(false);
    }
  }, [record]);

  const lock = useCallback(() => {
    setData(undefined);
    setError("");
  }, []);

  const importBackup = useCallback(async (value: string, passphrase: string) => {
    setBusy(true);
    setError("");
    try {
      const parsed = parseVaultBackup(value);
      const imported = await importVault(parsed, passphrase);
      setRecord(parsed);
      setData(imported);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not import wallet.");
      throw cause;
    } finally {
      setBusy(false);
    }
  }, []);

  const exportBackup = useCallback(() => {
    if (!record) throw new Error("No wallet to back up.");
    return exportVault(record);
  }, [record]);

  const value: NativeWallet = {
    record,
    data,
    address: data?.address ?? record?.address,
    arweaveAddress: data?.arweaveAddress ?? record?.arweaveAddress,
    arweaveJwk: data?.arweaveJwk,
    account,
    walletClient,
    unlocked: Boolean(data),
    busy,
    booted,
    error,
    create,
    unlock,
    lock,
    importBackup,
    exportBackup,
    clearError: () => setError(""),
  };

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

export function useNativeWallet(): NativeWallet {
  const value = useContext(WalletContext);
  if (!value) throw new Error("useNativeWallet must be used inside NativeWalletProvider");
  return value;
}
