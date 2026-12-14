import glassOrchard from "./assets/covers/glass-orchard.webp";
import lowTideRadio from "./assets/covers/low-tide-radio.webp";
import theLanternLine from "./assets/covers/the-lantern-line.webp";

export const heroCovers = [lowTideRadio, theLanternLine, glassOrchard] as const;

import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { loadSettings } from "./settings.js";

function hash(value: string): string {
  let result = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    result ^= value.charCodeAt(index);
    result = Math.imul(result, 16777619);
  }
  return (result >>> 0).toString(16).padStart(8, "0");
}

export function coverImage(seed: string, width = 600, height = 900): string {
  return `https://picsum.photos/seed/${hash(seed)}/${width}/${height}`;
}

const loaded = new Map<string, Promise<string>>();
const blank = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

function load(src: string): Promise<string> {
  let request = loaded.get(src);
  if (!request) {
    request = invoke<string>("remote_image", { proxy: loadSettings().proxy, url: src });
    loaded.set(src, request);
  }
  return request;
}

export function RemoteImage({ src, className = "", alt = "" }: { src: string; className?: string; alt?: string }) {
  const [source, setSource] = useState<string | undefined>(undefined);
  useEffect(() => {
    let active = true;
    void load(src).then((value) => { if (active) setSource(value); }).catch(() => { if (active) setSource(undefined); });
    return () => { active = false; };
  }, [src]);
  return <img className={className} src={source ?? blank} alt={alt} />;
}
