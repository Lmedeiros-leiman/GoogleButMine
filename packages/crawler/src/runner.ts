import { classifyResponse, failedFetchToRecord, unsupportedResponseToRecord } from "./classifier.js";
import { fetchJob } from "./fetcher.js";
import { htmlResponseToParsedPage } from "./parser.js";
import { applySingleHostPolicy } from "./policy.js";
import { classifyPageQuality } from "./quality-classifier.js";
import { RobotsCache } from "./robots.js";
import { CrawlerStorage } from "./storage.js";
import type { CrawlOptions, PageRecord } from "./types.js";
import { hostForUrl, normalizeJob } from "./url.js";

export type CrawlSummary = {
  visited: number;
  saved: number;
  frontierRemaining: number;
};

export async function runCrawler(options: CrawlOptions): Promise<CrawlSummary> {
  const storage = new CrawlerStorage(options.dbPath);
  const robotsCache = new RobotsCache(storage, {
    timeoutMs: options.timeoutMs,
    userAgent: options.userAgent
  });
  let saved = 0;

  try {
    for (const seed of options.seeds) {
      const seedHost = hostForUrl(seed);
      if (!seedHost) {
        continue;
      }

      storage.enqueueJob({
        kind: "crawl-job",
        url: seed,
        depth: 0,
        seedHost
      });
    }

    while (saved < options.maxPages) {
      const now = Date.now();
      const limitedHosts = hostsAtPageLimit(storage, options.maxPagesPerHost);
      const job = options.maxPagesPerHost === undefined
        ? storage.nextEligibleJob(now)
        : storage.nextEligibleJobExcludingHosts(now, limitedHosts);

      if (!job) {
        const soonest = options.maxPagesPerHost === undefined
          ? storage.soonestHostEligibleAt(now)
          : storage.soonestHostEligibleAtExcludingHosts(now, limitedHosts);
        const pendingCount = options.maxPagesPerHost === undefined
          ? storage.pendingJobCount()
          : storage.pendingJobCountExcludingHosts(limitedHosts);
        if (soonest === null || pendingCount === 0) {
          break;
        }
        const waitMs = Math.max(0, soonest - Date.now());
        if (waitMs > 0) {
          await sleep(waitMs);
        }
        continue;
      }

      const normalizedJob = normalizeJob(job);
      if (!normalizedJob) {
        continue;
      }

      const policyResult = applySingleHostPolicy(normalizedJob);
      if (policyResult.kind === "rejected-crawl-job") {
        continue;
      }

      if (!options.ignoreRobots) {
        const robotsResult = await robotsCache.checkUrl(policyResult.url);
        if (robotsResult.kind === "robots-disallowed") {
          storage.recordRobotsSkip(policyResult.url, "robots-disallowed", robotsResult.rule);
          continue;
        }
        if (robotsResult.kind === "robots-unavailable") {
          storage.recordRobotsSkip(policyResult.url, "robots-unavailable", robotsResult.reason);
          continue;
        }
      }

      const fetchResult = await fetchJob(policyResult, options.timeoutMs, options.maxBytes, options.userAgent);
      const record = recordFromFetchResult(fetchResult);
      storage.save(record);
      saved += 1;

      const host = hostForUrl(job.url);
      if (host) {
        storage.touchHostState(host, Date.now() + options.delayMs);
      }

      if (job.depth >= options.maxDepth || !("links" in record) || record.robotsDirectives.includes("nofollow")) {
        continue;
      }

      for (const link of record.links) {
        storage.enqueueJob({
          kind: "crawl-job",
          url: link,
          depth: job.depth + 1,
          seedHost: job.seedHost,
          discoveredFrom: record.finalUrl
        });
      }
    }

    return {
      visited: saved,
      saved,
      frontierRemaining: storage.pendingJobCount()
    };
  } finally {
    storage.close();
  }
}

function hostsAtPageLimit(storage: CrawlerStorage, maxPagesPerHost: number | undefined): Set<string> {
  if (maxPagesPerHost === undefined) {
    return new Set();
  }

  const limitedHosts = new Set<string>();
  for (const host of storage.pendingHosts()) {
    if (storage.savedCountForHost(host) >= maxPagesPerHost) {
      limitedHosts.add(host);
    }
  }

  return limitedHosts;
}

function recordFromFetchResult(fetchResult: Awaited<ReturnType<typeof fetchJob>>): PageRecord {
  if (fetchResult.kind === "fetch-failure") {
    return failedFetchToRecord(fetchResult);
  }

  const classified = classifyResponse(fetchResult);
  if (classified.kind === "unsupported-response") {
    return unsupportedResponseToRecord(classified);
  }

  return classifyPageQuality(htmlResponseToParsedPage(classified));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
