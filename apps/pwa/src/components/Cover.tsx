import type { CSSProperties } from "react";

const GRADIENTS = [
  "linear-gradient(155deg,#7d6b9e 0 45%,#3f3559 45% 64%,#d98b70 64%)",
  "linear-gradient(155deg,#8fb8a7 0 45%,#315b55 45% 64%,#e4b07a 64%)",
  "linear-gradient(155deg,#c68fa5 0 45%,#6e3e59 45% 64%,#e6c987 64%)",
  "linear-gradient(155deg,#8d9ec9 0 45%,#394665 45% 64%,#d9a486 64%)",
  "linear-gradient(155deg,#b9a36e 0 45%,#5f5134 45% 64%,#9db8a0 64%)",
];

function hash(value: string): number {
  let result = 0;
  for (let index = 0; index < value.length; index += 1) result = (result * 31 + value.charCodeAt(index)) | 0;
  return Math.abs(result);
}

export function Cover({ title, seed, className = "" }: { title: string; seed: string; className?: string }) {
  const style: CSSProperties = { background: GRADIENTS[hash(seed) % GRADIENTS.length] };
  const coverTitle = title.includes(":") ? title.split(":").pop()!.trim() : title;
  return (
    <div className={`cover ${className}`} style={style}>
      <b>{coverTitle}</b>
    </div>
  );
}
