import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { loadSettings, networkProxy } from "./settings.js";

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
const IMAGE_CACHE = "motto.desktop.images.v1";
const IMAGE_CACHE_LIMIT = 2_000_000;

type CachedImage = { value: string; savedAt: number };

let parsedImageCache: Record<string, CachedImage> | undefined;
let pendingCacheWrite: number | undefined;

function imageCache(): Record<string, CachedImage> {
  if (parsedImageCache) return parsedImageCache;
  try {
    const raw = localStorage.getItem(IMAGE_CACHE);
    if (!raw) {
      parsedImageCache = {};
      return parsedImageCache;
    }
    const value = JSON.parse(raw) as unknown;
    parsedImageCache = value && typeof value === "object" ? (value as Record<string, CachedImage>) : {};
  } catch {
    parsedImageCache = {};
  }
  return parsedImageCache;
}

function cachedImage(src: string): string | undefined {
  const value = imageCache()[src];
  return value && typeof value.value === "string" && typeof value.savedAt === "number" ? value.value : undefined;
}

function flushImageCache(): void {
  pendingCacheWrite = undefined;
  try {
    localStorage.setItem(IMAGE_CACHE, JSON.stringify(parsedImageCache ?? {}));
  } catch {
    return;
  }
}

function cacheImage(src: string, value: string): void {
  const values = imageCache();
  values[src] = { value, savedAt: Date.now() };
  const kept: Record<string, CachedImage> = {};
  let size = 0;
  const recent = Object.entries(values).sort((a, b) => b[1].savedAt - a[1].savedAt);
  for (const [key, entry] of recent) {
    if (Object.keys(kept).length >= 24 || size + entry.value.length > IMAGE_CACHE_LIMIT) continue;
    kept[key] = entry;
    size += entry.value.length;
  }
  parsedImageCache = kept;
  if (pendingCacheWrite === undefined) pendingCacheWrite = window.setTimeout(flushImageCache, 250);
}

async function fetchImage(src: string): Promise<string> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const value = await invoke<string>("remote_image", { proxy: networkProxy(loadSettings()), url: src });
      cacheImage(src, value);
      return value;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

function load(src: string): Promise<string> {
  let request = loaded.get(src);
  if (!request) {
    request = fetchImage(src).catch((error) => {
      loaded.delete(src);
      throw error;
    });
    loaded.set(src, request);
  }
  return request;
}

export function RemoteImage({ src, className = "", alt = "" }: { src: string; className?: string; alt?: string }) {
  const [source, setSource] = useState<string | undefined>(() => cachedImage(src));
  useEffect(() => {
    let active = true;
    const cached = cachedImage(src);
    if (cached) {
      setSource(cached);
      return;
    }
    setSource(undefined);
    void load(src).then((value) => { if (active) setSource(value); }).catch(() => { if (active) setSource(undefined); });
    return () => { active = false; };
  }, [src]);
  return <img className={className} src={source ?? blank} alt={alt} />;
}
