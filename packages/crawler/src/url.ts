import type { CrawlJob, NormalizedCrawlJob } from "./types.js";

export function normalizeUrl(input: string): string | null {
  try {
    const url = new URL(input);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return null;
    }

    url.hash = "";
    url.hostname = url.hostname.toLowerCase();

    if ((url.protocol === "http:" && url.port === "80") || (url.protocol === "https:" && url.port === "443")) {
      url.port = "";
    }

    if (url.pathname !== "/" && url.pathname.endsWith("/")) {
      url.pathname = url.pathname.slice(0, -1);
    }

    normalizeSearchParams(url);

    return url.toString();
  } catch {
    return null;
  }
}

export function hostForUrl(input: string): string | null {
  try {
    return new URL(input).host;
  } catch {
    return null;
  }
}

export function normalizeJob(job: CrawlJob): NormalizedCrawlJob | null {
  const normalized = normalizeUrl(job.url);
  if (!normalized) {
    return null;
  }

  return {
    kind: "normalized-crawl-job",
    url: normalized,
    depth: job.depth,
    seedHost: job.seedHost,
    ...(job.discoveredFrom ? { discoveredFrom: job.discoveredFrom } : {})
  };
}

export function resolveLink(href: string, baseUrl: string): string | null {
  try {
    return normalizeUrl(new URL(href, baseUrl).toString());
  } catch {
    return null;
  }
}

function normalizeSearchParams(url: URL): void {
  const keptParams = [...url.searchParams.entries()]
    .filter(([key, value]) => !shouldRemoveQueryParam(key, value))
    .sort(([keyA, valueA], [keyB, valueB]) => keyA.localeCompare(keyB) || valueA.localeCompare(valueB));

  url.search = "";
  for (const [key, value] of keptParams) {
    url.searchParams.append(key, value);
  }
}

function shouldRemoveQueryParam(key: string, value: string): boolean {
  const normalizedKey = key.toLowerCase();
  return (
    value === "" ||
    normalizedKey.startsWith("utm_") ||
    normalizedKey === "fbclid" ||
    normalizedKey === "gclid" ||
    normalizedKey === "sid" ||
    normalizedKey === "sessionid" ||
    normalizedKey === "session_id" ||
    normalizedKey === "phpsessid" ||
    normalizedKey === "jsessionid"
  );
}
