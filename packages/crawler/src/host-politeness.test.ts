import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CrawlerStorage } from "./storage.js";

describe("host politeness", () => {
  let storage: CrawlerStorage;
  let tempDir: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), "crawler-politeness-test-"));
    storage = new CrawlerStorage(join(tempDir, "test.sqlite"));
  });

  afterEach(() => {
    storage.close();
    rmSync(tempDir, { recursive: true, force: true });
  });

  describe("nextEligibleJob", () => {
    it("returns job when host has no state (first fetch)", () => {
      storage.enqueueJob({ kind: "crawl-job", url: "https://example.com/page", depth: 0, seedHost: "example.com" });

      const job = storage.nextEligibleJob(Date.now());

      expect(job).toBeDefined();
      expect(job!.url).toBe("https://example.com/page");
    });

    it("returns job when host cooldown has expired", () => {
      storage.enqueueJob({ kind: "crawl-job", url: "https://example.com/page", depth: 0, seedHost: "example.com" });
      storage.touchHostState("example.com", Date.now() - 100);

      const job = storage.nextEligibleJob(Date.now());

      expect(job).toBeDefined();
      expect(job!.url).toBe("https://example.com/page");
    });

    it("skips job whose host is still cooling down", () => {
      storage.enqueueJob({ kind: "crawl-job", url: "https://example.com/page", depth: 0, seedHost: "example.com" });
      storage.touchHostState("example.com", Date.now() + 5000);

      const job = storage.nextEligibleJob(Date.now());

      expect(job).toBeUndefined();
    });

    it("returns job for a different eligible host while one is cooling", () => {
      storage.enqueueJob({ kind: "crawl-job", url: "https://example.com/a", depth: 0, seedHost: "example.com" });
      storage.enqueueJob({ kind: "crawl-job", url: "https://other.com/b", depth: 0, seedHost: "other.com" });
      storage.touchHostState("example.com", Date.now() + 5000);

      const job = storage.nextEligibleJob(Date.now());

      expect(job).toBeDefined();
      expect(job!.url).toBe("https://other.com/b");
    });

    it("leaves the returned job pending until it is finalized", () => {
      storage.enqueueJob({ kind: "crawl-job", url: "https://example.com/page", depth: 0, seedHost: "example.com" });

      storage.nextEligibleJob(Date.now());
      const second = storage.nextEligibleJob(Date.now());

      expect(second).toBeDefined();
      expect(second!.url).toBe("https://example.com/page");
    });

    it("does not return retry-delayed jobs before their next attempt time", () => {
      const now = Date.now();
      storage.enqueueJob({ kind: "crawl-job", url: "https://example.com/page", depth: 0, seedHost: "example.com" });
      storage.scheduleRetry("https://example.com/page", 1, now + 5_000, "http-error:503");

      expect(storage.nextEligibleJob(now)).toBeUndefined();
      expect(storage.nextEligibleJob(now + 5_001)?.url).toBe("https://example.com/page");
    });

    it("persists retry state across storage instances", () => {
      const dbPath = join(tempDir, "test.sqlite");
      const now = Date.now();
      storage.enqueueJob({ kind: "crawl-job", url: "https://example.com/page", depth: 0, seedHost: "example.com" });
      storage.scheduleRetry("https://example.com/page", 1, now + 5_000, "http-error:503");
      storage.close();

      storage = new CrawlerStorage(dbPath);
      expect(storage.nextEligibleJob(now)).toBeUndefined();
      const job = storage.nextEligibleJob(now + 5_001);
      expect(job?.attemptCount).toBe(1);
    });
  });

  describe("soonestHostEligibleAt", () => {
    it("returns null when no pending jobs exist", () => {
      const result = storage.soonestHostEligibleAt(Date.now());

      expect(result).toBeNull();
    });

    it("returns null when pending jobs have no host state", () => {
      storage.enqueueJob({ kind: "crawl-job", url: "https://example.com/page", depth: 0, seedHost: "example.com" });

      const result = storage.soonestHostEligibleAt(Date.now());

      expect(result).toBeNull();
    });

    it("returns the soonest next_fetch_after among hosts with pending jobs", () => {
      const future = Date.now() + 2000;
      storage.enqueueJob({ kind: "crawl-job", url: "https://example.com/a", depth: 0, seedHost: "example.com" });
      storage.enqueueJob({ kind: "crawl-job", url: "https://other.com/b", depth: 0, seedHost: "other.com" });
      storage.touchHostState("example.com", future + 1000);
      storage.touchHostState("other.com", future);

      const result = storage.soonestHostEligibleAt(Date.now());

      expect(result).toBe(future);
    });

    it("ignores hosts whose cooldown has already passed", () => {
      const future = Date.now() + 2000;
      storage.enqueueJob({ kind: "crawl-job", url: "https://example.com/a", depth: 0, seedHost: "example.com" });
      storage.enqueueJob({ kind: "crawl-job", url: "https://other.com/b", depth: 0, seedHost: "other.com" });
      storage.touchHostState("example.com", Date.now() - 100);
      storage.touchHostState("other.com", future);

      const result = storage.soonestHostEligibleAt(Date.now());

      expect(result).toBe(future);
    });
  });

  describe("touchHostState", () => {
    it("inserts a new host state row on first call", () => {
      const nextFetchAfter = Date.now() + 500;

      storage.touchHostState("example.com", nextFetchAfter);

      storage.enqueueJob({ kind: "crawl-job", url: "https://example.com/page", depth: 0, seedHost: "example.com" });
      const job = storage.nextEligibleJob(Date.now());
      expect(job).toBeUndefined();
    });

    it("updates existing row on subsequent calls", () => {
      storage.touchHostState("example.com", Date.now() + 5000);
      storage.touchHostState("example.com", Date.now() - 100);

      storage.enqueueJob({ kind: "crawl-job", url: "https://example.com/page", depth: 0, seedHost: "example.com" });
      const job = storage.nextEligibleJob(Date.now());
      expect(job).toBeDefined();
    });
  });
});
