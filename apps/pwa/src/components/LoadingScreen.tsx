export function LoadingScreen({ label }: { label: string }) {
  return (
    <section className="screen loading-screen" aria-busy="true">
      <div className="loading-state" role="status" aria-live="polite">
        <span className="loader" aria-hidden="true" />
        <p>{label}</p>
      </div>
    </section>
  );
}
