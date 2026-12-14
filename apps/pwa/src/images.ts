import glassOrchard from "./assets/covers/glass-orchard.webp";
import lowTideRadio from "./assets/covers/low-tide-radio.webp";
import theLanternLine from "./assets/covers/the-lantern-line.webp";

export const welcomeCovers = [lowTideRadio, theLanternLine, glassOrchard] as const;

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
