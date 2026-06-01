import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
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
    expect(summary.skips.total).toBe(0);
    expect(summary.skips.byReason).toEqual([]);
    expect(summary.skips.recent).toEqual([]);
    expect(summary.hosts).toEqual([]);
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
    storage.enqueueJob({
      kind: "crawl-job",
      url: "https://waiting.example/queued",
      depth: 0,
      seedHost: "waiting.example"
    });
    storage.enqueueJob({
      kind: "crawl-job",
      url: "https://attempts-only.example/",
      depth: 0,
      seedHost: "attempts-only.example"
    });
    storage.nextJob();
    storage.save(makeIndexableRecord("https://example.com", "Example"));
    storage.save(makeDeadRecord("https://example.com/missing"));
    storage.recordRobotsSkip("https://attempts-only.example/disallowed", "robots-disallowed", "/private");
    storage.recordCrawlSkip("https://example.com/search?q=test", "search-url", "https://example.com");

    const summary = storage.inspectSummary(1);
    storage.close();

    expect(summary.records.total).toBe(2);
    expect(summary.records.byKind).toEqual([
      { kind: "dead-page-record", count: 1 },
      { kind: "indexable-page-record", count: 1 }
    ]);
    expect(summary.frontier.byStatus).toEqual([
      { status: "pending", count: 2 },
      { status: "visited", count: 2 }
    ]);
    expect(summary.attempts.total).toBe(3);
    expect(summary.attempts.recent).toHaveLength(1);
    expect(summary.skips.total).toBe(1);
    expect(summary.skips.byReason).toEqual([{ reason: "search-url", count: 1 }]);
    expect(summary.skips.recent).toEqual([
      {
        url: "https://example.com/search?q=test",
        reason: "search-url",
        sourceUrl: "https://example.com",
        createdAt: expect.any(String)
      }
    ]);
    expect(summary.examples.byKind["indexable-page-record"]).toHaveLength(1);
    expect(summary.examples.byKind["dead-page-record"]).toEqual([{ url: "https://example.com/missing", reason: "http-error" }]);
    expect(summary.hosts).toEqual([
      {
        host: "example.com",
        records: 2,
        pendingJobs: 1,
        visitedJobs: 1,
        attempts: 2,
        indexableRecords: 1,
        deadRecords: 1
      },
      {
        host: "attempts-only.example",
        records: 0,
        pendingJobs: 1,
        visitedJobs: 0,
        attempts: 1,
        indexableRecords: 0,
        deadRecords: 0
      },
      {
        host: "waiting.example",
        records: 0,
        pendingJobs: 0,
        visitedJobs: 1,
        attempts: 0,
        indexableRecords: 0,
        deadRecords: 0
      }
    ]);
  });

  it("migrates existing crawl_jobs tables with retry columns", () => {
    const dbPath = join(tempDir, "old-schema.sqlite");
    const db = new Database(dbPath);
    db.exec(`
      create table crawl_jobs (
        url text primary key,
        depth integer not null,
        seed_host text not null,
        discovered_from text,
        status text not null,
        created_at text not null,
        updated_at text not null
      );
      insert into crawl_jobs (url, depth, seed_host, discovered_from, status, created_at, updated_at)
      values ('https://example.com/', 0, 'example.com', null, 'pending', '2026-05-31T00:00:00.000Z', '2026-05-31T00:00:00.000Z');
    `);
    db.close();

    const storage = new CrawlerStorage(dbPath);
    const job = storage.nextEligibleJob(Date.now());
    storage.close();

    expect(job?.url).toBe("https://example.com/");
    expect(job?.attemptCount).toBe(0);
  });

  it("stores normalized and canonical URLs in queryable columns", () => {
    const dbPath = join(tempDir, "canonical.sqlite");
    const storage = new CrawlerStorage(dbPath);
    storage.save(makeIndexableRecord("https://example.com/page?b=2&a=1", "Page", "https://example.com/canonical"));
    storage.save(makeIndexableRecord("https://example.com/duplicate?a=1&b=2", "Duplicate", "https://EXAMPLE.com/canonical/"));
    storage.save(makeDeadRecord("https://example.com/missing?sid=abc"));
    storage.close();

    const db = new Database(dbPath, { readonly: true });
    const canonicalRows = db
      .prepare(
        `
        select canonical_url, count(*) as count
        from page_records
        where canonical_url is not null
        group by canonical_url
      `
      )
      .all() as Array<{ canonical_url: string; count: number }>;
    const deadRow = db
      .prepare("select normalized_url, canonical_url from page_records where url = @url")
      .get({ url: "https://example.com/missing?sid=abc" }) as { normalized_url: string; canonical_url: string | null };
    db.close();

    expect(canonicalRows).toEqual([{ canonical_url: "https://example.com/canonical", count: 2 }]);
    expect(deadRow).toEqual({
      normalized_url: "https://example.com/missing",
      canonical_url: null
    });
  });
});

function makeIndexableRecord(url: string, title: string, canonicalUrl: string | null = null): PageRecord {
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
    canonicalUrl,
    canonicalDecision: canonicalUrl
      ? {
          kind: "canonical-duplicate",
          url,
          canonicalUrl
        }
      : {
          kind: "canonical-primary",
          url
        },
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
