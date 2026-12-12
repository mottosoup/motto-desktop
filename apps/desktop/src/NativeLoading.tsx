export function NativeLoading({ label, compact = false }: { label: string; compact?: boolean }) {
  return (
    <div className={`native-loading${compact ? " compact" : ""}`} role="status" aria-live="polite">
      <span className="native-spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}
