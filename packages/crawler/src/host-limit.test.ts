import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CrawlerStorage } from "./storage.js";

describe("host page limits", () => {
  let storage: CrawlerStorage;
  let tempDir: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), "crawler-host-limit-test-"));
    storage = new CrawlerStorage(join(tempDir, "test.sqlite"));
  });

  afterEach(() => {
    storage.close();
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("counts saved records for a host", () => {
    storage.save(makeDeadRecord("https://example.com/a"));
    storage.save(makeDeadRecord("https://example.com/b"));
    storage.save(makeDeadRecord("https://other.com/a"));

    expect(storage.savedCountForHost("example.com")).toBe(2);
    expect(storage.savedCountForHost("other.com")).toBe(1);
  });

  it("returns distinct pending hosts", () => {
    storage.enqueueJob(makeJob("https://example.com/a", "example.com"));
    storage.enqueueJob(makeJob("https://example.com/b", "example.com"));
    storage.enqueueJob(makeJob("https://other.com/a", "other.com"));

    expect(storage.pendingHosts()).toEqual(["example.com", "other.com"]);
  });

  it("returns the next eligible job from a host that is not excluded", () => {
    storage.enqueueJob(makeJob("https://example.com/a", "example.com"));
    storage.enqueueJob(makeJob("https://other.com/a", "other.com"));

    const job = storage.nextEligibleJobExcludingHosts(Date.now(), new Set(["example.com"]));

    expect(job?.url).toBe("https://other.com/a");
  });

  it("returns undefined when all eligible jobs are excluded", () => {
    storage.enqueueJob(makeJob("https://example.com/a", "example.com"));

    const job = storage.nextEligibleJobExcludingHosts(Date.now(), new Set(["example.com"]));

    expect(job).toBeUndefined();
  });

  it("does not mark excluded hosts as visited", () => {
    storage.enqueueJob(makeJob("https://example.com/a", "example.com"));

    storage.nextEligibleJobExcludingHosts(Date.now(), new Set(["example.com"]));

    expect(storage.pendingJobCount()).toBe(1);
  });

  it("counts pending jobs outside excluded hosts", () => {
    storage.enqueueJob(makeJob("https://example.com/a", "example.com"));
    storage.enqueueJob(makeJob("https://example.com/b", "example.com"));
    storage.enqueueJob(makeJob("https://other.com/a", "other.com"));

    expect(storage.pendingJobCountExcludingHosts(new Set(["example.com"]))).toBe(1);
  });
});

function makeJob(url: string, seedHost: string) {
  return {
    kind: "crawl-job" as const,
    url,
    depth: 0,
    seedHost
  };
}

function makeDeadRecord(url: string) {
  return {
    kind: "dead-page-record" as const,
    url,
    fetchedAt: new Date().toISOString(),
    reason: "network-error" as const
  };
}
