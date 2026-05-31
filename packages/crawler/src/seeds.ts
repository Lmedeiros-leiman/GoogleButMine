import { readFileSync } from "node:fs";
import { normalizeUrl } from "./url.js";

export type SeedInput = {
  raw: string;
  normalizedUrl: string;
};

export function parseSeedLine(line: string): SeedInput | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#")) return null;

  const raw = trimmed;
  const candidate = toAbsoluteUrl(raw);
  const normalizedUrl = normalizeUrl(candidate);
  if (!normalizedUrl) return null;

  return { raw, normalizedUrl };
}

function toAbsoluteUrl(raw: string): string {
  if (raw.includes("://")) return raw;

  const colonIdx = raw.indexOf(":");
  if (colonIdx === -1) return `https://${raw}`;

  // If the part before ":" has no dots, it's a protocol-like token (e.g. "mailto", "ftp")
  // rather than a bare host:port pair like "example.com:8080".
  // Pass it through as-is so normalizeUrl can reject unsupported protocols.
  const beforeColon = raw.slice(0, colonIdx);
  if (!beforeColon.includes(".")) return raw;

  return `https://${raw}`;
}

export function loadSeedsFromFile(filePath: string): {
  seeds: SeedInput[];
  skippedCount: number;
} {
  const lines = readFileSync(filePath, "utf-8").split("\n");
  const seeds: SeedInput[] = [];
  let skippedCount = 0;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const seed = parseSeedLine(line);
    if (seed) {
      seeds.push(seed);
    } else {
      skippedCount++;
    }
  }

  return { seeds, skippedCount };
}
