import { coverImage } from "../images.js";

export function Cover({ title, seed, className = "" }: { title: string; seed: string; className?: string }) {
  const coverTitle = title.includes(":") ? title.split(":").pop()!.trim() : title;
  return (
    <div className={`cover ${className}`}>
      <img src={coverImage(seed)} alt="" loading="lazy" draggable={false} />
      <b>{coverTitle}</b>
    </div>
  );
}
