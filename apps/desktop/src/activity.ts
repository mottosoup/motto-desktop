export type WalletActivity = {
  id: string;
  title: string;
  asset: "SEI" | "AR";
  amount: string;
  direction: "in" | "out";
  txId: string;
  at: number;
};

const KEY = "motto.wallet.activity";

export function loadActivity(): WalletActivity[] {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as WalletActivity[]) : [];
  } catch {
    return [];
  }
}

export function addActivity(entry: WalletActivity): WalletActivity[] {
  const next = [entry, ...loadActivity()].slice(0, 50);
  localStorage.setItem(KEY, JSON.stringify(next));
  return next;
}
