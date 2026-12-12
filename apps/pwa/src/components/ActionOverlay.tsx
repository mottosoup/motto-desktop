export function ActionOverlay({ title, message }: { title: string; message: string }) {
  return (
    <div className="action-overlay" role="dialog" aria-modal="true" aria-labelledby="action-overlay-title">
      <div className="action-overlay-card">
        <span className="action-spinner" aria-hidden="true" />
        <p className="eyebrow">In progress</p>
        <h2 id="action-overlay-title">{title}</h2>
        <p>{message}</p>
        <p className="action-warning">Keep this tab open and stay online until this finishes. This can take a few minutes.</p>
      </div>
    </div>
  );
}
