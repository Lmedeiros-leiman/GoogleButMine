import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CrawlerStorage } from "./storage.js";
import type { PageRecord } from "./types.js";

describe("CrawlerStorage inspectSummary", () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), "crawler-inspect-test-"));
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("returns zero totals for an empty database", () => {
    const storage = new CrawlerStorage(join(tempDir, "empty.sqlite"));
    const summary = storage.inspectSummary(5);
    storage.close();

    expect(summary.records.total).toBe(0);
    expect(summary.records.byKind).toEqual([]);
    expect(summary.frontier.byStatus).toEqual([]);
    expect(summary.attempts.total).toBe(0);
  });

  it("returns record, job, attempt, and example aggregates", () => {
    const storage = new CrawlerStorage(join(tempDir, "filled.sqlite"));
    storage.enqueueJob({
      kind: "crawl-job",
      url: "https://example.com",
      depth: 0,
      seedHost: "example.com"
    });
    storage.nextJob();
    storage.enqueueJob({
      kind: "crawl-job",
      url: "https://example.com/next",
      depth: 1,
      seedHost: "example.com",
      discoveredFrom: "https://example.com"
    });
    storage.save(makeIndexableRecord("https://example.com", "Example"));
    storage.save(makeDeadRecord("https://example.com/missing"));

    const summary = storage.inspectSummary(1);
    storage.close();

    expect(summary.records.total).toBe(2);
    expect(summary.records.byKind).toEqual([
      { kind: "dead-page-record", count: 1 },
      { kind: "indexable-page-record", count: 1 }
    ]);
    expect(summary.frontier.byStatus).toEqual([
      { status: "pending", count: 1 },
      { status: "visited", count: 1 }
    ]);
    expect(summary.attempts.total).toBe(2);
    expect(summary.attempts.recent).toHaveLength(1);
    expect(summary.examples.byKind["indexable-page-record"]).toHaveLength(1);
    expect(summary.examples.byKind["dead-page-record"]).toEqual([{ url: "https://example.com/missing", reason: "http-error" }]);
  });
});

function makeIndexableRecord(url: string, title: string): PageRecord {
  return {
    kind: "indexable-page-record",
    url,
    finalUrl: url,
    fetchedAt: "2026-05-31T00:00:00.000Z",
    status: 200,
    contentType: "text/html",
    title,
    links: [],
    visibleText: "Useful text ".repeat(40),
    textLength: 480,
    headings: [],
    canonicalUrl: null,
    robotsDirectives: [],
    formSignals: []
  };
}

function makeDeadRecord(url: string): PageRecord {
  return {
    kind: "dead-page-record",
    url,
    fetchedAt: "2026-05-31T00:00:01.000Z",
    reason: "http-error",
    status: 404
  };
}
