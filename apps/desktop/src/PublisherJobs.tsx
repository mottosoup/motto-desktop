import { useState } from "react";
import { formatEther } from "viem";
import { NativeLoading } from "./NativeLoading.js";
import { usePublishJobs, type PublishJob, type PublishStage } from "./publish-jobs.js";

type Story = { id: `0x${string}`; index: number; free: boolean; price: bigint };

const LABELS: Record<PublishStage, string> = {
  queued: "Queued",
  preparing: "Preparing",
  "uploading-content": "Uploading content",
  signing: "Signing manifest",
  "uploading-manifest": "Uploading manifest",
  publishing: "Publishing to Sei",
  confirming: "Confirming",
  done: "Published",
  error: "Stopped",
  paused: "File needed",
};

export function PublisherJobs({ stories, storiesLoading }: { stories: Story[]; storiesLoading: boolean }) {
  const { jobs, resume } = usePublishJobs();
  const [open, setOpen] = useState<string | undefined>();
  const [file, setFile] = useState<File | undefined>();
  const visible = jobs;
  const completed = jobs.filter((job) => job.stage === "done").length;
  return (
    <section className="pub-jobs">
      {visible.length > 0 ? (
        <div className="pub-job-list">
          {visible.map((job) => (
            <JobRow key={job.id} job={job} open={open === job.id} onOpen={() => setOpen(open === job.id ? undefined : job.id)} onResume={async () => {
              if (job.stage === "paused" && !file) return;
              await resume(job.id, file);
              setFile(undefined);
            }} file={file} setFile={setFile} />
          ))}
        </div>
      ) : null}
      <div className="pub-onchain-head"><h3>Published on Sei</h3>{!storiesLoading ? <span>{stories.length}</span> : null}</div>
      {storiesLoading ? <NativeLoading compact label="Reading your chapters…" /> : null}
      {!storiesLoading && stories.length === 0 && completed === 0 ? <p className="native-empty">No chapters published from this wallet yet.</p> : null}
      {!storiesLoading ? stories.map((story) => (
        <div className="pub-story-row" key={story.id}>
          <span className="pub-story-num">{story.index}</span>
          <div><strong>Chapter {story.index}</strong><small>{story.free ? "Free" : `${formatEther(story.price)} SEI`}</small></div>
          <code>{story.id.slice(0, 10)}…</code>
        </div>
      )) : null}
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
    <div className={`pub-job ${active ? "active" : ""}`}>
      <button className="pub-job-row" onClick={onOpen}>
        <span className="pub-job-index">{job.chapterIndex}</span>
        <span className="pub-job-main"><strong>{job.title}</strong><small>{LABELS[job.stage]} · {job.mode === "free" ? "Free" : `${job.price} SEI`}</small></span>
        <span className={`pub-job-state ${job.stage}`}>{LABELS[job.stage]}</span>
      </button>
      {active ? <div className="pub-progress"><i style={{ width: `${Math.max(4, ((progress + 1) / 6) * 100)}%` }} /></div> : null}
      {active ? <p className="pub-job-warning">Keep Motto open and stay online. This can take a few minutes.</p> : null}
      {open ? (
        <div className="pub-job-detail">
          <p>{job.message}</p>
          {job.error ? <p className="native-error">{job.error}</p> : null}
          {job.chapterId ? <div className="pub-job-meta"><span>Chapter</span><code>{job.chapterId}</code></div> : null}
          {job.contentTx ? <div className="pub-job-meta"><span>Content</span><code>{job.contentTx}</code></div> : null}
          {job.manifestTx ? <div className="pub-job-meta"><span>Manifest</span><code>{job.manifestTx}</code></div> : null}
          {job.txHash ? <div className="pub-job-meta"><span>Sei tx</span><code>{job.txHash}</code></div> : null}
          {job.stage === "paused" || job.stage === "error" ? (
            <>
              <label className="pub-job-file">Choose chapter file to continue
                <input type="file" onChange={(event) => setFile(event.target.files?.[0])} />
              </label>
              <button className="nw-primary" disabled={job.stage === "paused" && !file} onClick={onResume}>Resume publication</button>
            </>
          ) : null}
          {job.stage === "done" && job.chapterId ? (
            <button className="nw-secondary" onClick={() => void navigator.clipboard?.writeText(`motto://chapter/${job.chapterId}`)}>Copy chapter link</button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
