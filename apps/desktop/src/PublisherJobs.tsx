import { useState } from "react";
import { formatEther } from "viem";
import { NativeLoading } from "./NativeLoading.js";
import { usePublishJobs, type PublishJob, type PublishStage } from "./publish-jobs.js";

type Story = { id: `0x${string}`; index: number; free: boolean; price: bigint };

const LABELS: Record<PublishStage, string> = {
  queued: "Queued",
  preparing: "Preparing",
  "uploading-content": "Uploading",
  signing: "Signing",
  "uploading-manifest": "Uploading",
  publishing: "Publishing",
  confirming: "Confirming",
  done: "Published",
  error: "Stopped",
  paused: "Paused",
};

export function PublisherJobs({ stories, storiesLoading }: { stories: Story[]; storiesLoading: boolean }) {
  const { jobs, resume } = usePublishJobs();
  const [open, setOpen] = useState<string | undefined>();
  const [file, setFile] = useState<File | undefined>();
  const completed = jobs.filter((job) => job.stage === "done").length;
  const showOnchain = stories.length > 0 || completed > 0 || jobs.length === 0;
  return (
    <section className="publisher-list">
      {jobs.length > 0 ? (
        <div className="publisher-job-list">
          {jobs.map((job) => (
            <JobRow key={job.id} job={job} open={open === job.id} onOpen={() => setOpen(open === job.id ? undefined : job.id)} onResume={async () => {
              if (job.stage === "paused" && !file) return;
              await resume(job.id, file);
              setFile(undefined);
            }} file={file} setFile={setFile} />
          ))}
        </div>
      ) : null}

      {showOnchain ? <div className="publisher-onchain">
        <div className="publisher-onchain-head"><h3>Published</h3>{!storiesLoading ? <span>{stories.length}</span> : null}</div>
        {storiesLoading ? <NativeLoading compact label="Reading your chapters…" /> : null}
        {!storiesLoading && stories.length === 0 && completed === 0 ? (
          <div className="publisher-empty">
            <p>No chapters yet.</p>
            <span>Add a chapter to see it here.</span>
          </div>
        ) : null}
        {!storiesLoading ? stories.map((story) => (
          <div className="publisher-story" key={story.id}>
            <span className="publisher-story-num">{story.index}</span>
            <div><strong>Chapter {story.index}</strong><small>{story.free ? "Free" : `${formatEther(story.price)} SEI`}</small></div>
            <code>{story.id.slice(0, 12)}…</code>
          </div>
        )) : null}
      </div> : null}
    </section>
  );
}

function JobRow({ job, open, onOpen, onResume, file, setFile }: {
  job: PublishJob;
  open: boolean;
  onOpen: () => void;
  onResume: () => void;
  file: File | undefined;
  setFile: (file: File | undefined) => void;
}) {
  const active = !["done", "error", "paused"].includes(job.stage);
  const progress = job.stage === "done" ? 100 : ["queued", "preparing", "uploading-content", "signing", "uploading-manifest", "publishing", "confirming"].indexOf(job.stage);
  return (
    <div className={`publisher-job ${active ? "active" : ""}`}>
      <button className="publisher-job-row" onClick={onOpen}>
        <span className="publisher-job-index">{job.chapterIndex}</span>
        <span className="publisher-job-main"><strong>{job.title}</strong><small>{job.mode === "free" ? "Free chapter" : `${job.price} SEI · Paid chapter`}</small></span>
        <span className={`publisher-job-state ${job.stage}`}>{LABELS[job.stage]}</span>
      </button>
      {active ? <div className="publisher-progress"><i style={{ width: `${Math.max(4, ((progress + 1) / 6) * 100)}%` }} /></div> : null}
      {active ? <p className="publisher-job-warning">Keep Motto open and stay online. This can take a few minutes.</p> : null}
      {open ? (
        <div className="publisher-job-detail">
          <p>{job.message}</p>
          {job.error ? <p className="publisher-error">{job.error}</p> : null}
          {job.chapterId ? <div className="publisher-job-meta"><span>Chapter</span><code>{job.chapterId}</code></div> : null}
          {job.contentTx ? <div className="publisher-job-meta"><span>Content</span><code>{job.contentTx}</code></div> : null}
          {job.manifestTx ? <div className="publisher-job-meta"><span>Manifest</span><code>{job.manifestTx}</code></div> : null}
          {job.txHash ? <div className="publisher-job-meta"><span>Sei tx</span><code>{job.txHash}</code></div> : null}
          {job.stage === "paused" || job.stage === "error" ? (
            <>
              <label className="publisher-job-file">Choose chapter file{job.stage === "paused" ? "" : " (if needed)"}
                <input type="file" onChange={(event) => setFile(event.target.files?.[0])} />
              </label>
              <button className="publisher-secondary" disabled={job.stage === "paused" && !file} onClick={onResume}>Resume publishing</button>
            </>
          ) : null}
          {job.stage === "done" && job.chapterId ? (
            <button className="publisher-secondary" onClick={() => void navigator.clipboard?.writeText(`motto://chapter/${job.chapterId}`)}>Copy chapter link</button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
