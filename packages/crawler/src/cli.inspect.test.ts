import { execFile } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CrawlerStorage } from "./storage.js";
import type { CrawlerInspectSummary, PageRecord } from "./types.js";

const execFileAsync = promisify(execFile);

describe("crawler inspect CLI", () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), "crawler-cli-inspect-test-"));
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("prints parseable JSON without extra text", async () => {
    const dbPath = join(tempDir, "inspect.sqlite");
    const storage = new CrawlerStorage(dbPath);
    storage.save(makeDeadRecord("https://example.com/missing"));
    storage.close();

    const { stdout } = await execFileAsync("node", ["--import", "tsx", "packages/crawler/src/cli.ts", "inspect", "--db", dbPath, "--json"], {
      cwd: process.cwd()
    });

    const summary = JSON.parse(stdout) as CrawlerInspectSummary;
    expect(summary.records.total).toBe(1);
    expect(summary.records.byKind).toEqual([{ kind: "dead-page-record", count: 1 }]);
    expect(summary.hosts).toEqual([
      {
        host: "example.com",
        records: 1,
        pendingJobs: 0,
        visitedJobs: 0,
        attempts: 1,
        indexableRecords: 0,
        deadRecords: 1
      }
    ]);
  });

  it("prints all host summaries in human output with --hosts", async () => {
    const dbPath = join(tempDir, "hosts.sqlite");
    const storage = new CrawlerStorage(dbPath);
    for (let index = 0; index < 11; index += 1) {
      storage.save(makeDeadRecord(`https://host-${index}.example/missing`));
    }
    storage.close();

    const { stdout } = await execFileAsync("node", ["--import", "tsx", "packages/crawler/src/cli.ts", "inspect", "--db", dbPath, "--hosts"], {
      cwd: process.cwd()
    });

    expect(stdout).toContain("Hosts");
    expect(stdout).toContain("host-0.example records=1 pending=0 visited=0 attempts=1 indexable=0 dead=1");
    expect(stdout).toContain("host-10.example records=1 pending=0 visited=0 attempts=1 indexable=0 dead=1");
  });
});

function makeDeadRecord(url: string): PageRecord {
  return {
    kind: "dead-page-record",
    url,
    fetchedAt: "2026-05-31T00:00:01.000Z",
    reason: "http-error",
    status: 404
  };
}
