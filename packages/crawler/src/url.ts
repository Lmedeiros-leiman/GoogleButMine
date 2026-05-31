import type { CrawlJob, NormalizedCrawlJob } from "./types.js";

export function normalizeUrl(input: string): string | null {
  try {
    const url = new URL(input);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return null;
    }

    url.hash = "";
    for (const param of [...url.searchParams.keys()]) {
      if (param.toLowerCase().startsWith("utm_") || param === "fbclid" || param === "gclid") {
        url.searchParams.delete(param);
      }
    }

    if ((url.protocol === "http:" && url.port === "80") || (url.protocol === "https:" && url.port === "443")) {
      url.port = "";
    }

    if (url.pathname !== "/" && url.pathname.endsWith("/")) {
      url.pathname = url.pathname.slice(0, -1);
    }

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
