import { NativeLoading } from "./NativeLoading.js";
import { usePublishJobs, type PublishStage } from "./publish-jobs.js";

const STEPS: PublishStage[] = [
  "preparing",
  "uploading-content",
  "signing",
  "uploading-manifest",
  "publishing",
  "confirming",
];

export function PublishOverlay() {
  const { overlayJob, overlayOpen, dismissOverlay, requestPublisherChapters } = usePublishJobs();
  if (!overlayOpen || !overlayJob) return null;
  const active = !["done", "error", "paused"].includes(overlayJob.stage);
  const current = STEPS.indexOf(overlayJob.stage);
  const progress = overlayJob.stage === "done" ? 100 : Math.max(4, Math.round(((current + 1) / STEPS.length) * 100));
  return (
    <div className="pub-overlay" role="dialog" aria-modal="true" aria-labelledby="pub-overlay-title">
      <div className="pub-overlay-card">
        {active ? <NativeLoading compact label={overlayJob.message} /> : null}
        <p className="native-kicker">Publishing</p>
        <h2 id="pub-overlay-title">
          {overlayJob.stage === "done" ? "Chapter published." : overlayJob.stage === "error" ? "Publishing stopped." : "Publishing your chapter."}
        </h2>
        <p>{overlayJob.title} · Chapter {overlayJob.displayIndex ?? overlayJob.chapterIndex}</p>
        {active ? <div className="pub-progress"><i style={{ width: `${progress}%` }} /></div> : null}
        {active ? <p className="pub-overlay-warning">Keep Motto open and stay online. Publishing can take a few minutes and must not be interrupted.</p> : null}
        {overlayJob.stage === "paused" ? <p className="pub-overlay-warning">Publication is paused. Open your chapters and choose the file again to continue.</p> : null}
        {overlayJob.error ? <p className="native-error">{overlayJob.error}</p> : null}
        <div className="pub-overlay-actions">
          <button className="nw-primary" onClick={requestPublisherChapters}>{overlayJob.stage === "done" ? "View my chapters" : "View publishing status"}</button>
          {active ? <button className="nw-secondary" onClick={dismissOverlay}>Keep waiting in background</button> : null}
        </div>
      </div>
    </div>
  );
}
