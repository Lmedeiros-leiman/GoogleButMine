import Database from "better-sqlite3";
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

  it("adds and backfills host columns for an existing database", () => {
    storage.close();
    const dbPath = join(tempDir, "legacy.sqlite");
    const db = new Database(dbPath);
    db.exec(`
      create table page_records (
        url text primary key,
        final_url text,
        kind text not null,
        status integer,
        fetched_at text not null,
        record_json text not null
      );
      create table crawl_jobs (
        url text primary key,
        depth integer not null,
        seed_host text not null,
        discovered_from text,
        status text not null,
        created_at text not null,
        updated_at text not null
      );
      create table crawl_attempts (
        id integer primary key autoincrement,
        url text not null,
        record_kind text not null,
        status integer,
        attempted_at text not null
      );
      create table robots_policies (
        host text primary key,
        fetched_at text not null,
        status integer not null,
        body text,
        parsed_json text,
        expires_at text not null
      );
      create table host_states (
        host text primary key,
        next_fetch_after integer not null,
        updated_at text not null
      );
      insert into page_records (url, final_url, kind, status, fetched_at, record_json)
      values ('https://example.com/legacy', null, 'dead-page-record', 404, '2026-05-31T00:00:00.000Z', '{"kind":"dead-page-record","url":"https://example.com/legacy","fetchedAt":"2026-05-31T00:00:00.000Z","reason":"http-error","status":404}');
      insert into crawl_attempts (url, record_kind, status, attempted_at)
      values ('https://example.com/legacy', 'dead-page-record', 404, '2026-05-31T00:00:00.000Z');
    `);
    db.close();

    storage = new CrawlerStorage(dbPath);

    expect(storage.savedCountForHost("example.com")).toBe(1);
    expect(storage.inspectSummary(5).hosts).toContainEqual(
      expect.objectContaining({
        host: "example.com",
        records: 1,
        attempts: 1
      })
    );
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

  it("selects and counts outside excluded hosts from a large pending frontier", () => {
    for (let index = 0; index < 2500; index += 1) {
      storage.enqueueJob(makeJob(`https://example.com/${index}`, "example.com"));
      storage.enqueueJob(makeJob(`https://other.com/${index}`, "other.com"));
    }

    expect(storage.pendingJobCountExcludingHosts(new Set(["example.com"]))).toBe(2500);

    const job = storage.nextEligibleJobExcludingHosts(Date.now(), new Set(["example.com"]));

    expect(job?.seedHost).toBe("other.com");
    expect(job?.url).toBe("https://other.com/0");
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
