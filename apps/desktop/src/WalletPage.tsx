import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { invoke } from "@tauri-apps/api/core";
import { usePublicClient } from "wagmi";
import { formatEther, formatUnits, isAddress, parseEther, parseUnits, type Address, type Hex } from "viem";
import QRCode from "qrcode";
import { AtlasIcon } from "./AtlasIcon.js";
import { addActivity, loadActivity, type WalletActivity } from "./activity.js";
import { formatUsd, usdValue } from "@motto/protocol";
import { useUsdPrices } from "./prices.js";
import type { JWKInterface } from "arweave";
import { fetchBalance } from "./arweave.js";
import { useNativeWallet } from "./native-wallet.js";
import { sendArweave } from "./publisher.js";
import { sei } from "./wallet.js";
import { NativeLoading } from "./NativeLoading.js";
import { ActionOverlay } from "./ActionOverlay.js";

type Asset = "SEI" | "AR";
type Sheet = "receive" | "send" | "backup" | null;

function short(value: string): string {
  return value.length > 16 ? `${value.slice(0, 8)}…${value.slice(-6)}` : value;
}

function amount(value: string, decimals = 4): string {
  const number = Number(value);
  if (!Number.isFinite(number)) return "—";
  const places = Math.abs(number) > 0 && Math.abs(number) < 0.01 ? 6 : decimals;
  return number.toFixed(places).replace(/\.?0+$/, "");
}

function isArweaveAddress(value: string): boolean {
  if (!/^[a-zA-Z0-9_-]{43}$/.test(value)) return false;
  try {
    return atob(value.replace(/-/g, "+").replace(/_/g, "/")).length === 32;
  } catch {
    return false;
  }
}

export function WalletPage() {
  const wallet = useNativeWallet();
  const prices = useUsdPrices();
  const publicClient = usePublicClient({ chainId: sei.id });
  const [passphrase, setPassphrase] = useState("");
  const [confirmPassphrase, setConfirmPassphrase] = useState("");
  const [unlockPassphrase, setUnlockPassphrase] = useState("");
  const [restore, setRestore] = useState(false);
  const [arweaveJwk, setArweaveJwk] = useState<JWKInterface | undefined>();
  const [arweaveKeyName, setArweaveKeyName] = useState("");
  const [backupText, setBackupText] = useState("");
  const [restorePassphrase, setRestorePassphrase] = useState("");
  const [localError, setLocalError] = useState("");
  const [sheet, setSheet] = useState<Sheet>(null);
  const [asset, setAsset] = useState<Asset>("SEI");
  const [recipient, setRecipient] = useState("");
  const [sendAmount, setSendAmount] = useState("");
  const [review, setReview] = useState(false);
  const [sending, setSending] = useState(false);
  const [qr, setQr] = useState("");
  const [activity, setActivity] = useState<WalletActivity[]>(loadActivity);
  const [notice, setNotice] = useState("");

  const seiBalance = useQuery({
    queryKey: ["wallet-sei-balance", wallet.address, sei.id],
    enabled: Boolean(wallet.unlocked && wallet.address && publicClient),
    queryFn: () => publicClient!.getBalance({ address: wallet.address! }),
    refetchInterval: 15_000,
  });
  const arBalance = useQuery({
    queryKey: ["wallet-ar-balance", wallet.arweaveAddress],
    enabled: Boolean(wallet.unlocked && wallet.arweaveAddress),
    queryFn: () => fetchBalance(wallet.arweaveAddress!),
    refetchInterval: 30_000,
  });

  const seiValue = seiBalance.data !== undefined ? formatEther(seiBalance.data) : "—";
  const arValue = arBalance.data ? formatUnits(BigInt(arBalance.data), 12) : "—";
  const currentBalance = asset === "SEI" ? seiValue : arValue;
  const currentAddress = asset === "SEI" ? wallet.address ?? "" : wallet.arweaveAddress ?? "";
  const seiUsd = prices.data && seiBalance.data !== undefined ? usdValue(seiBalance.data, 18, prices.data.sei) : undefined;
  const arUsd = prices.data && arBalance.data ? usdValue(BigInt(arBalance.data), 12, prices.data.ar) : undefined;
  const currentUsd = asset === "SEI" ? seiUsd : arUsd;

  function activityUsd(entry: WalletActivity): number | undefined {
    if (!prices.data || !Number.isFinite(Number(entry.amount))) return undefined;
    const value = usdValue(entry.amount, entry.asset === "SEI" ? 18 : 12, entry.asset === "SEI" ? prices.data.sei : prices.data.ar);
    return Number.isFinite(value) ? value : undefined;
  }

  function networkFeeUsd(): string | undefined {
    if (!prices.data) return undefined;
    const value = usdValue(asset === "SEI" ? 400_000_000_000_000n : 200_000_000_000n, asset === "SEI" ? 18 : 12, asset === "SEI" ? prices.data.sei : prices.data.ar);
    return `≈ ${formatUsd(value)}`;
  }

  function sendAmountUsd(): string | undefined {
    if (!prices.data || !sendAmount) return undefined;
    const value = usdValue(sendAmount, asset === "SEI" ? 18 : 12, asset === "SEI" ? prices.data.sei : prices.data.ar);
    return Number.isFinite(value) ? `≈ ${formatUsd(value)}` : undefined;
  }

  useEffect(() => {
    if (sheet === "backup") {
      try { setBackupText(wallet.exportBackup()); } catch { setBackupText(""); }
    }
  }, [sheet, wallet]);

  useEffect(() => {
    if (sheet !== "receive" || !currentAddress) return;
    void QRCode.toDataURL(currentAddress, {
      margin: 1,
      width: 320,
      color: { dark: "#2c2833", light: "#fffefb" },
    }).then(setQr).catch(() => setQr(""));
  }, [sheet, currentAddress]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 2600);
    return () => window.clearTimeout(timer);
  }, [notice]);

  function open(next: Sheet, nextAsset: Asset = asset) {
    setLocalError("");
    setReview(false);
    setSendAmount("");
    setAsset(nextAsset);
    setRecipient("");
    setSheet(next);
  }

  function close() {
    setSheet(null);
    setReview(false);
    setLocalError("");
  }

  async function createWallet() {
    setLocalError("");
    if (passphrase !== confirmPassphrase) return setLocalError("Passphrases do not match.");
    try {
      await wallet.create(passphrase, arweaveJwk);
      setPassphrase("");
      setConfirmPassphrase("");
      setSheet("backup");
    } catch { /* wallet.error renders it */ }
  }

  async function unlockWallet() {
    setLocalError("");
    try {
      await wallet.unlock(unlockPassphrase);
      setUnlockPassphrase("");
    } catch { /* wallet.error renders it */ }
  }

  async function restoreWallet() {
    setLocalError("");
    if (!backupText) return setLocalError("Choose a backup file.");
    try {
      await wallet.importBackup(backupText, restorePassphrase);
      setBackupText("");
      setRestorePassphrase("");
      setRestore(false);
    } catch { /* wallet.error renders it */ }
  }

  async function downloadBackup() {
    if (!backupText) return;
    const filename = `motto-wallet-${wallet.address?.slice(2, 8) ?? "backup"}.json`;
    try {
      const path = await invoke<string>("save_wallet_backup", { contents: backupText, filename });
      setNotice(`Backup saved to ${path}.`);
    } catch {
      const blob = new Blob([backupText], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.click();
      URL.revokeObjectURL(url);
      setNotice("Backup file created.");
    }
  }

  async function copy(value: string, message = "Copied.") {
    try {
      await navigator.clipboard.writeText(value);
      setNotice(message);
    } catch {
      setLocalError("Could not copy.");
    }
  }

  function maxAmount() {
    const value = Number(currentBalance);
    if (!Number.isFinite(value)) return;
    const reserve = asset === "SEI" ? 0.01 : 0.01;
    setSendAmount(Math.max(0, value - reserve).toFixed(asset === "SEI" ? 4 : 6));
  }

  function amountError(): string {
    if (!recipient) return "Enter a recipient.";
    if (asset === "SEI" && !isAddress(recipient)) return "Enter a valid SEI address.";
    if (asset === "AR" && !isArweaveAddress(recipient)) return "Enter a valid AR address.";
    const value = Number(sendAmount);
    if (!Number.isFinite(value) || value <= 0) return "Enter an amount.";
    if (value >= Number(currentBalance || 0)) return "Amount exceeds balance.";
    return "";
  }

  async function send() {
    setLocalError("");
    const problem = amountError();
    if (problem) return setLocalError(problem);
    if (!wallet.walletClient) return setLocalError("Unlock your wallet first.");
    if (!wallet.address || !wallet.account) return setLocalError("Unlock your wallet first.");
    const from = wallet.address;
    const account = wallet.account;
    setSending(true);
    try {
      let txId = "";
      if (asset === "SEI") {
        if (!publicClient) throw new Error("Sei unavailable.");
        const value = parseEther(sendAmount);
        const gas = await publicClient.estimateGas({ account, to: recipient as Address, value });
        const gasPrice = await publicClient.getGasPrice();
        const hash: Hex = await wallet.walletClient.sendTransaction({
          account,
          to: recipient as Address,
          value,
          gas,
          gasPrice,
          chain: sei,
        });
        await publicClient.waitForTransactionReceipt({ hash });
        txId = hash;
        await seiBalance.refetch();
      } else {
        if (!wallet.arweaveJwk) throw new Error("Arweave key unavailable.");
        txId = await sendArweave(wallet.arweaveJwk, recipient, parseUnits(sendAmount, 12).toString());
        await arBalance.refetch();
      }
      setActivity(addActivity({
        id: crypto.randomUUID(),
        title: `Sent ${asset}`,
        asset,
        amount: sendAmount,
        direction: "out",
        txId,
        at: Date.now(),
      }));
      setSheet(null);
      setReview(false);
      setSendAmount("");
      setNotice(`${asset} sent. ${short(txId)}`);
    } catch (cause) {
      setLocalError(cause instanceof Error ? cause.message : "Send failed.");
    } finally {
      setSending(false);
    }
  }

  if (!wallet.booted) {
    return <div className="nw-gate"><NativeLoading label="Opening wallet…" /></div>;
  }

  if (!wallet.record) {
    return (
      <div className="nw-gate">
        <div className="nw-gate-card">
          <p className="native-kicker">New wallet</p>
          <h2>Create your wallet.</h2>
          <p>Your SEI and AR keys stay encrypted on this device. Back up the wallet before you add funds.</p>
          <label>Passphrase (8+ characters)<input type="password" value={passphrase} onChange={(event) => setPassphrase(event.target.value)} autoComplete="new-password" /></label>
          <label>Confirm passphrase<input type="password" value={confirmPassphrase} onChange={(event) => setConfirmPassphrase(event.target.value)} autoComplete="new-password" /></label>
          <label>Existing Arweave key (optional)<input type="file" accept="application/json,.json" onChange={async (event) => {
            const file = event.target.files?.[0];
            if (!file) return;
            try {
              const parsed = JSON.parse(await file.text()) as JWKInterface;
              if (parsed.kty !== "RSA") throw new Error("Not an RSA JWK.");
              setArweaveJwk(parsed);
              setArweaveKeyName(file.name);
            } catch (cause) {
              setArweaveJwk(undefined);
              setArweaveKeyName("");
              setLocalError(cause instanceof Error ? cause.message : "Could not read key.");
            }
          }} /></label>
          <p className="nw-fine">{arweaveKeyName ? `Using ${arweaveKeyName}` : "Keeps an existing AR balance. Leave empty to create one."}</p>
          <button className="nw-primary" disabled={wallet.busy || passphrase.length < 8} onClick={createWallet}>{wallet.busy ? "Creating…" : "Create wallet"}</button>
          <button className="nw-link" onClick={() => setRestore((value) => !value)}>Restore from backup</button>
          {restore ? (
            <div className="nw-restore">
              <label>Backup file<input type="file" accept="application/json,.json" onChange={async (event) => {
                const file = event.target.files?.[0];
                setBackupText(file ? await file.text() : "");
              }} /></label>
              <label>Backup passphrase<input type="password" value={restorePassphrase} onChange={(event) => setRestorePassphrase(event.target.value)} /></label>
              <button className="nw-secondary" disabled={!backupText || restorePassphrase.length < 8 || wallet.busy} onClick={restoreWallet}>Restore wallet</button>
            </div>
          ) : null}
          {wallet.error || localError ? <p className="native-error">{wallet.error || localError}</p> : null}
        </div>
      </div>
    );
  }

  if (!wallet.unlocked) {
    return (
      <div className="nw-gate">
        <div className="nw-gate-card">
          <p className="native-kicker">Wallet locked</p>
          <h2>Unlock your wallet.</h2>
          <p>{wallet.address ? short(wallet.address) : "Encrypted wallet"} · SEI + AR</p>
          <label>Passphrase<input type="password" value={unlockPassphrase} onChange={(event) => setUnlockPassphrase(event.target.value)} autoFocus onKeyDown={(event) => { if (event.key === "Enter") void unlockWallet(); }} /></label>
          <button className="nw-primary" disabled={wallet.busy || !unlockPassphrase} onClick={unlockWallet}>{wallet.busy ? "Unlocking…" : "Unlock"}</button>
          <button className="nw-link" onClick={() => setRestore((value) => !value)}>Restore a different backup</button>
          {restore ? (
            <div className="nw-restore">
              <label>Backup file<input type="file" accept="application/json,.json" onChange={async (event) => {
                const file = event.target.files?.[0];
                setBackupText(file ? await file.text() : "");
              }} /></label>
              <label>Backup passphrase<input type="password" value={restorePassphrase} onChange={(event) => setRestorePassphrase(event.target.value)} /></label>
              <button className="nw-secondary" disabled={!backupText || restorePassphrase.length < 8 || wallet.busy} onClick={restoreWallet}>Restore wallet</button>
            </div>
          ) : null}
          {wallet.error || localError ? <p className="native-error">{wallet.error || localError}</p> : null}
        </div>
      </div>
    );
  }

  return (
    <section className="nw">
      <div className="nw-balances">
        <article className="nw-balance sei">
          {seiBalance.isLoading ? <NativeLoading compact label="Reading SEI balance…" /> : (
            <>
              <p className="nw-amount">{amount(seiValue)}<span>SEI</span></p>
              {seiUsd !== undefined ? <p className="nw-usd">≈ {formatUsd(seiUsd)}</p> : null}
              <p>Readers pay for paid chapters. Publishing one costs a tiny fee.</p>
              <div className="nw-actions">
                <button onClick={() => open("receive", "SEI")}>Receive</button>
                <button onClick={() => open("send", "SEI")}>Send</button>
              </div>
            </>
          )}
        </article>
        <article className="nw-balance ar">
          {arBalance.isLoading ? <NativeLoading compact label="Reading AR balance…" /> : (
            <>
              <p className="nw-amount">{amount(arValue)}<span>AR</span></p>
              {arUsd !== undefined ? <p className="nw-usd">≈ {formatUsd(arUsd)}</p> : null}
              <p>Pays for your comic files when you publish.</p>
              <div className="nw-actions">
                <button onClick={() => open("receive", "AR")}>Receive</button>
                <button onClick={() => open("send", "AR")}>Send</button>
              </div>
            </>
          )}
        </article>
      </div>

      <div className="nw-backup">
        <div><strong>Back up your wallet</strong><span>{wallet.record ? `Created ${new Date(wallet.record.createdAt).toLocaleDateString()}` : ""}</span></div>
        <button onClick={() => open("backup")}>Back up</button>
      </div>

      <section className="nw-activity">
        <h2>Activity</h2>
        {activity.length === 0 ? <p className="native-empty">No activity yet.</p> : (
          <div className="nw-table">
            <div className="nw-row head"><span>Date</span><span>Entry</span><span>Amount</span></div>
            {activity.map((entry) => (
              <div className="nw-row" key={entry.id}>
                <span className="nw-date">{new Date(entry.at).toLocaleDateString(undefined, { month: "short", day: "2-digit" }).toUpperCase()}</span>
                <span className="nw-entry">{entry.title}</span>
                <span className={`nw-value ${entry.direction === "in" ? "credit" : ""}`}>{entry.amount === "—" ? "" : `${entry.direction === "in" ? "+" : "−"}${amount(entry.amount)}`}<small>{entry.amount === "—" ? "" : entry.asset}</small>{activityUsd(entry) !== undefined ? <small className="nw-usd">≈ {formatUsd(activityUsd(entry)!)}</small> : null}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="nw-lock-row"><button className="nw-link" onClick={wallet.lock}>Lock wallet</button></div>

      {sheet ? (
        <div className="nw-overlay" role="dialog" aria-modal="true" onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
          <div className="nw-sheet">
            <div className="nw-sheet-head">
              <h2>{sheet === "receive" ? "Receive" : sheet === "send" ? "Send" : "Back up wallet"}</h2>
              <button className="nw-close" onClick={close} aria-label="Close"><AtlasIcon name="close" /></button>
            </div>
            {sheet === "receive" ? (
              <div className="nw-sheet-body">
                <div className="nw-tabs"><button className={asset === "SEI" ? "active" : ""} onClick={() => setAsset("SEI")}>SEI</button><button className={asset === "AR" ? "active" : ""} onClick={() => setAsset("AR")}>AR</button></div>
                <div className="nw-receive">
                  {qr ? <img src={qr} alt={`${asset} address`} /> : null}
                  <div><strong>{asset} address</strong><p>{asset === "SEI" ? "For paid chapters. Readers pay here; publishers pay a tiny fee." : "For publishing your comic files."}</p></div>
                </div>
                <div className="nw-address"><code>{currentAddress}</code><button onClick={() => void copy(currentAddress)}>Copy</button></div>
                <p className="nw-fine">Send only {asset} on the {asset === "SEI" ? "Sei" : "Arweave"} network.</p>
              </div>
            ) : null}
            {sheet === "send" ? (
              <div className="nw-sheet-body">
                <div className="nw-tabs"><button className={asset === "SEI" ? "active" : ""} onClick={() => { setAsset("SEI"); setRecipient(wallet.address ?? ""); setSendAmount(""); setReview(false); }}>SEI</button><button className={asset === "AR" ? "active" : ""} onClick={() => { setAsset("AR"); setRecipient(""); setSendAmount(""); setReview(false); }}>AR</button></div>
                {!review ? (
                  <div className="nw-form">
                    <label>Recipient<input value={recipient} onChange={(event) => setRecipient(event.target.value)} placeholder={asset === "SEI" ? "0x…" : "Arweave address"} /></label>
                    <label>Amount <strong>Available {amount(currentBalance, 6)} {asset}{currentUsd !== undefined ? ` · ≈ ${formatUsd(currentUsd)}` : ""}</strong><span className="nw-amount-row"><input value={sendAmount} onChange={(event) => setSendAmount(event.target.value)} inputMode="decimal" placeholder="0.00" /><button onClick={maxAmount}>MAX</button></span></label>
                    <div className="nw-fee"><span>Network fee</span><strong>~{asset === "SEI" ? "0.0004 SEI" : "0.0002 AR"}{networkFeeUsd() ? ` · ${networkFeeUsd()}` : ""}</strong></div>
                    <p className="nw-warning">Transfers cannot be reversed.</p>
                    {localError ? <p className="native-error">{localError}</p> : null}
                    <div className="nw-sheet-actions"><button onClick={close}>Cancel</button><button className="nw-primary" disabled={sending || Boolean(amountError())} onClick={() => { setLocalError(""); setReview(true); }}>Review</button></div>
                  </div>
                ) : (
                  <div className="nw-form">
                    <div className="nw-confirm">
                      <div><span>To</span><strong>{recipient}</strong></div>
                      <div><span>Amount</span><strong>{sendAmount} {asset}{sendAmountUsd() ? ` · ${sendAmountUsd()}` : ""}</strong></div>
                      <div><span>Fee</span><strong>~{asset === "SEI" ? "0.0004 SEI" : "0.0002 AR"}{networkFeeUsd() ? ` · ${networkFeeUsd()}` : ""}</strong></div>
                    </div>
                    {localError ? <p className="native-error">{localError}</p> : null}
                    <div className="nw-sheet-actions"><button onClick={() => setReview(false)}>Back</button><button className="nw-primary" disabled={sending} onClick={() => void send()}>{sending ? "Sending…" : "Send"}</button></div>
                  </div>
                )}
              </div>
            ) : null}
            {sheet === "backup" ? (
              <div className="nw-sheet-body">
                <p className="nw-fine">One encrypted file. Keep it separate from this device.</p>
                <p className="nw-warning">Without a backup, Motto cannot recover your wallet.</p>
                <div className="nw-sheet-actions"><button onClick={() => void copy(backupText, "Backup copied.")}>Copy backup</button><button className="nw-primary" onClick={() => void downloadBackup()}>Download</button></div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {sending ? <ActionOverlay title={`Sending ${asset}`} message={asset === "SEI" ? "Waiting for Sei confirmation…" : "Waiting for Arweave confirmation…"} /> : null}
      {notice ? <div className="nw-toast">{notice}</div> : null}
    </section>
  );
}
