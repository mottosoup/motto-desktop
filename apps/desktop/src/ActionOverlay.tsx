import { NativeLoading } from "./NativeLoading.js";

export function ActionOverlay({ title, message }: { title: string; message: string }) {
  return (
    <div className="action-overlay" role="dialog" aria-modal="true" aria-labelledby="action-overlay-title">
      <div className="action-overlay-card">
        <NativeLoading compact label={message} />
        <p className="native-kicker">In progress</p>
        <h2 id="action-overlay-title">{title}</h2>
        <p className="action-overlay-warning">Keep Motto open and stay online until this finishes. This can take a few minutes.</p>
      </div>
    </div>
  );
}
