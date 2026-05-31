import type { AllowedCrawlJob, NormalizedCrawlJob, RejectedCrawlJob } from "./types.js";

export function applySingleHostPolicy(job: NormalizedCrawlJob): AllowedCrawlJob | RejectedCrawlJob {
  const url = new URL(job.url);

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return reject(job, "unsupported-protocol");
  }

  if (url.host !== job.seedHost) {
    return reject(job, "cross-host");
  }

  return {
    kind: "allowed-crawl-job",
    url: job.url,
    depth: job.depth,
    seedHost: job.seedHost,
    ...(job.discoveredFrom ? { discoveredFrom: job.discoveredFrom } : {})
  };
}

function reject(job: NormalizedCrawlJob, reason: RejectedCrawlJob["reason"]): RejectedCrawlJob {
  return {
    kind: "rejected-crawl-job",
    url: job.url,
    depth: job.depth,
    seedHost: job.seedHost,
    reason,
    ...(job.discoveredFrom ? { discoveredFrom: job.discoveredFrom } : {})
  };
}
