import { execFile } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CrawlerStorage } from "./storage.js";

const execFileAsync = promisify(execFile);

const CLI = ["--import", "tsx", "packages/crawler/src/cli.ts"];

describe("crawler crawl --seeds CLI", () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), "crawler-cli-seeds-test-"));
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("enqueues seeds from a file with bare domains", async () => {
    const seedFile = join(tempDir, "seeds.txt");
    writeFileSync(seedFile, "example.com\n");
    const dbPath = join(tempDir, "test.sqlite");

    await execFileAsync("node", [...CLI, "crawl", "--seeds", seedFile, "--max-pages", "0", "--db", dbPath], {
      cwd: process.cwd()
    });

    const storage = new CrawlerStorage(dbPath);
    try {
      expect(storage.pendingJobCount()).toBe(1);
    } finally {
      storage.close();
    }
  });

  it("combines --seed and --seeds and deduplicates via ON CONFLICT", async () => {
    const seedFile = join(tempDir, "seeds.txt");
    writeFileSync(seedFile, "example.com\nanother.com\n");
    const dbPath = join(tempDir, "test.sqlite");

    await execFileAsync("node", [
      ...CLI, "crawl",
      "--seed", "https://example.com/",
      "--seeds", seedFile,
      "--max-pages", "0",
      "--db", dbPath
    ], { cwd: process.cwd() });

    const storage = new CrawlerStorage(dbPath);
    try {
      // example.com appears in both --seed and --seeds; should be deduped → 2 total
      expect(storage.pendingJobCount()).toBe(2);
    } finally {
      storage.close();
    }
  });

  it("skips comments and blank lines from seed file", async () => {
    const seedFile = join(tempDir, "seeds.txt");
    writeFileSync(seedFile, "# comment\n\nexample.com\n  \n");
    const dbPath = join(tempDir, "test.sqlite");

    await execFileAsync("node", [...CLI, "crawl", "--seeds", seedFile, "--max-pages", "0", "--db", dbPath], {
      cwd: process.cwd()
    });

    const storage = new CrawlerStorage(dbPath);
    try {
      expect(storage.pendingJobCount()).toBe(1);
    } finally {
      storage.close();
    }
  });

  it("exits with non-zero code when neither --seed nor --seeds is provided", async () => {
    const dbPath = join(tempDir, "test.sqlite");
    await expect(
      execFileAsync("node", [...CLI, "crawl", "--max-pages", "0", "--db", dbPath], {
        cwd: process.cwd()
      })
    ).rejects.toThrow();
  });

  it("accepts --max-pages-per-host", async () => {
    const dbPath = join(tempDir, "test.sqlite");

    await execFileAsync("node", [
      ...CLI, "crawl",
      "--seed", "https://example.com/",
      "--max-pages", "0",
      "--max-pages-per-host", "1",
      "--db", dbPath
    ], { cwd: process.cwd() });

    const storage = new CrawlerStorage(dbPath);
    try {
      expect(storage.pendingJobCount()).toBe(1);
    } finally {
      storage.close();
    }
  });

  it("accepts crawl trap tuning options", async () => {
    const dbPath = join(tempDir, "test.sqlite");

    await execFileAsync("node", [
      ...CLI, "crawl",
      "--seed", "https://example.com/",
      "--max-pages", "0",
      "--max-url-depth", "4",
      "--max-query-params", "2",
      "--db", dbPath
    ], { cwd: process.cwd() });

    const storage = new CrawlerStorage(dbPath);
    try {
      expect(storage.pendingJobCount()).toBe(1);
    } finally {
      storage.close();
    }
  });

  it("rejects --max-pages-per-host 0", async () => {
    const dbPath = join(tempDir, "test.sqlite");

    await expect(
      execFileAsync("node", [
        ...CLI, "crawl",
        "--seed", "https://example.com/",
        "--max-pages", "0",
        "--max-pages-per-host", "0",
        "--db", dbPath
      ], { cwd: process.cwd() })
    ).rejects.toThrow();
  });

  it("rejects non-integer --max-pages-per-host values", async () => {
    const dbPath = join(tempDir, "test.sqlite");

    await expect(
      execFileAsync("node", [
        ...CLI, "crawl",
        "--seed", "https://example.com/",
        "--max-pages", "0",
        "--max-pages-per-host", "1.5",
        "--db", dbPath
      ], { cwd: process.cwd() })
    ).rejects.toThrow();
  });

  it("rejects negative crawl trap tuning values", async () => {
    const dbPath = join(tempDir, "test.sqlite");

    await expect(
      execFileAsync("node", [
        ...CLI, "crawl",
        "--seed", "https://example.com/",
        "--max-pages", "0",
        "--max-url-depth", "-1",
        "--db", dbPath
      ], { cwd: process.cwd() })
    ).rejects.toThrow();
  });

  it("rejects non-integer crawl trap tuning values", async () => {
    const dbPath = join(tempDir, "test.sqlite");

    await expect(
      execFileAsync("node", [
        ...CLI, "crawl",
        "--seed", "https://example.com/",
        "--max-pages", "0",
        "--max-query-params", "1.5",
        "--db", dbPath
      ], { cwd: process.cwd() })
    ).rejects.toThrow();
  });
});
