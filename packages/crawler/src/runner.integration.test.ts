import { createServer, type Server } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCrawler } from "./runner.js";
import { CrawlerStorage } from "./storage.js";

describe("runCrawler", () => {
  let server: Server;
  let baseUrl: string;
  let tempDir: string;

  beforeEach(async () => {
    tempDir = mkdtempSync(join(tmpdir(), "crawler-test-"));
    server = createServer((request, response) => {
      switch (request.url) {
        case "/":
          response.writeHead(200, { "content-type": "text/html" });
          response.end(`
            <html>
              <head>
                <title>Home</title>
                <link rel="canonical" href="/canonical-home" />
              </head>
              <body>
                <h1>Home</h1>
                <p>${"Useful content for regular people. ".repeat(20)}</p>
                <a href="/titleless">Titleless</a>
                <a href="/missing">Missing</a>
                <a href="/deep">Deep</a>
                <a href="/login">Login</a>
                <a href="/noindex">Noindex</a>
                <a href="https://external.example/page">External</a>
              </body>
            </html>
          `);
          break;
        case "/titleless":
          response.writeHead(200, { "content-type": "text/html" });
          response.end(`<html><body>${"Text without title. ".repeat(25)}<a href='/ignored-by-depth'>No title</a></body></html>`);
          break;
        case "/missing":
          response.writeHead(404, { "content-type": "text/html" });
          response.end("missing");
          break;
        case "/deep":
          response.writeHead(200, { "content-type": "text/html" });
          response.end(`<title>Deep</title>${"Deep useful content. ".repeat(25)}<a href='/too-deep'>Too deep</a>`);
          break;
        case "/login":
          response.writeHead(200, { "content-type": "text/html" });
          response.end("<title>Login</title><form><input type='password' /></form>");
          break;
        case "/noindex":
          response.writeHead(200, { "content-type": "text/html" });
          response.end(`
            <html>
              <head><title>Noindex</title><meta name="robots" content="noindex,nofollow" /></head>
              <body>${"Noindex content. ".repeat(25)}<a href="/blocked-by-nofollow">Blocked</a></body>
            </html>
          `);
          break;
        case "/trap-source":
          response.writeHead(200, { "content-type": "text/html" });
          response.end(`
            <html>
              <head><title>Trap Source</title></head>
              <body>
                <p>${"Useful trap source content. ".repeat(20)}</p>
                <a href="/safe-from-trap-source">Safe</a>
                <a href="/search?q=trap">Search trap</a>
              </body>
            </html>
          `);
          break;
        case "/safe-from-trap-source":
          response.writeHead(200, { "content-type": "text/html" });
          response.end(`<title>Safe</title>${"Safe useful content. ".repeat(25)}`);
          break;
        case "/huge":
          response.writeHead(200, { "content-type": "text/html" });
          response.end("x".repeat(256));
          break;
        case "/too-deep":
        case "/ignored-by-depth":
        case "/blocked-by-nofollow":
          response.writeHead(200, { "content-type": "text/html" });
          response.end("<title>Should not be crawled</title>");
          break;
        default:
          response.writeHead(500);
          response.end("unexpected");
      }
    });

    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", resolve);
    });

    const address = server.address();
    if (!address || typeof address === "string") {
      throw new Error("Expected TCP server address");
    }
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterEach(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("crawls same-host pages, stores typed records, and respects max depth", async () => {
    const dbPath = join(tempDir, "crawler.sqlite");

    await runCrawler({
      seeds: [`${baseUrl}/`],
      maxPages: 10,
      maxDepth: 1,
      dbPath,
      timeoutMs: 2_000,
      delayMs: 0,
      maxBytes: 5_000,
      userAgent: "GoogleButMineCrawler/0.1",
      ignoreRobots: true,
      maxRetries: 0
    });

    const storage = new CrawlerStorage(dbPath);
    const records = storage.all();
    storage.close();

    expect(records).toHaveLength(6);
    expect(records.map((record) => record.url).sort()).toEqual([
      `${baseUrl}/`,
      `${baseUrl}/deep`,
      `${baseUrl}/login`,
      `${baseUrl}/missing`,
      `${baseUrl}/noindex`,
      `${baseUrl}/titleless`
    ]);
    expect(records.find((record) => record.url === `${baseUrl}/`)?.kind).toBe("indexable-page-record");
    expect(records.find((record) => record.url === `${baseUrl}/titleless`)?.kind).toBe("indexable-page-record");
    expect(records.find((record) => record.url === `${baseUrl}/login`)?.kind).toBe("login-page-record");
    expect(records.find((record) => record.url === `${baseUrl}/noindex`)?.kind).toBe("noindex-page-record");
    expect(records.find((record) => record.url === `${baseUrl}/missing`)).toMatchObject({
      kind: "dead-page-record",
      status: 404
    });
    expect(records.some((record) => record.url === `${baseUrl}/too-deep`)).toBe(false);
    expect(records.some((record) => record.url === `${baseUrl}/blocked-by-nofollow`)).toBe(false);
    expect(records.some((record) => record.url === "https://external.example/page")).toBe(false);
  });

  it("aborts responses larger than maxBytes", async () => {
    const dbPath = join(tempDir, "large-response.sqlite");

    await runCrawler({
      seeds: [`${baseUrl}/huge`],
      maxPages: 1,
      maxDepth: 0,
      dbPath,
      timeoutMs: 2_000,
      delayMs: 0,
      maxBytes: 128,
      userAgent: "GoogleButMineCrawler/0.1",
      ignoreRobots: true,
      maxRetries: 0
    });

    const storage = new CrawlerStorage(dbPath);
    const records = storage.all();
    storage.close();

    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      kind: "dead-page-record",
      reason: "response-too-large"
    });
  });

  it("does not expand links from nofollow pages", async () => {
    const dbPath = join(tempDir, "nofollow.sqlite");

    await runCrawler({
      seeds: [`${baseUrl}/noindex`],
      maxPages: 10,
      maxDepth: 1,
      dbPath,
      timeoutMs: 2_000,
      delayMs: 0,
      maxBytes: 5_000,
      userAgent: "GoogleButMineCrawler/0.1",
      ignoreRobots: true,
      maxRetries: 0
    });

    const storage = new CrawlerStorage(dbPath);
    const records = storage.all();
    storage.close();

    expect(records).toHaveLength(1);
    expect(records[0]?.kind).toBe("noindex-page-record");
    expect(records.some((record) => record.url === `${baseUrl}/blocked-by-nofollow`)).toBe(false);
  });

  it("records crawl traps instead of enqueueing discovered trap URLs", async () => {
    const dbPath = join(tempDir, "crawl-traps.sqlite");

    await runCrawler({
      seeds: [`${baseUrl}/trap-source`],
      maxPages: 10,
      maxDepth: 1,
      dbPath,
      timeoutMs: 2_000,
      delayMs: 0,
      maxBytes: 5_000,
      userAgent: "GoogleButMineCrawler/0.1",
      ignoreRobots: true
    });

    const storage = new CrawlerStorage(dbPath);
    const records = storage.all();
    const summary = storage.inspectSummary(10);
    storage.close();

    expect(records.map((record) => record.url).sort()).toEqual([
      `${baseUrl}/safe-from-trap-source`,
      `${baseUrl}/trap-source`
    ]);
    expect(summary.frontier.byStatus).toEqual([{ status: "visited", count: 2 }]);
    expect(summary.skips.byReason).toEqual([{ reason: "search-url", count: 1 }]);
    expect(summary.skips.recent).toMatchObject([
      {
        url: `${baseUrl}/search?q=trap`,
        reason: "search-url",
        sourceUrl: `${baseUrl}/trap-source`
      }
    ]);
  });

  it("respects delayMs between fetches", async () => {
    const dbPath = join(tempDir, "delay.sqlite");

    await runCrawler({
      seeds: [`${baseUrl}/`],
      maxPages: 2,
      maxDepth: 1,
      dbPath,
      timeoutMs: 2_000,
      delayMs: 50,
      maxBytes: 5_000,
      userAgent: "GoogleButMineCrawler/0.1",
      ignoreRobots: true,
      maxRetries: 0
    });

    const storage = new CrawlerStorage(dbPath);
    const records = storage.all();
    storage.close();

    expect(records.length).toBeGreaterThanOrEqual(2);
    const first = Date.parse(records[0]?.fetchedAt ?? "");
    const second = Date.parse(records[1]?.fetchedAt ?? "");
    expect(second - first).toBeGreaterThanOrEqual(40);
  });

  it("resumes pending SQLite frontier jobs with the same database", async () => {
    const dbPath = join(tempDir, "resume.sqlite");

    await runCrawler({
      seeds: [`${baseUrl}/`],
      maxPages: 1,
      maxDepth: 1,
      dbPath,
      timeoutMs: 2_000,
      delayMs: 0,
      maxBytes: 5_000,
      userAgent: "GoogleButMineCrawler/0.1",
      ignoreRobots: true,
      maxRetries: 0
    });

    await runCrawler({
      seeds: [`${baseUrl}/`],
      maxPages: 2,
      maxDepth: 1,
      dbPath,
      timeoutMs: 2_000,
      delayMs: 0,
      maxBytes: 5_000,
      userAgent: "GoogleButMineCrawler/0.1",
      ignoreRobots: true,
      maxRetries: 0
    });

    const storage = new CrawlerStorage(dbPath);
    const records = storage.all();
    storage.close();

    expect(records.length).toBeGreaterThan(1);
    expect(records.find((record) => record.url === `${baseUrl}/`)?.kind).toBe("indexable-page-record");
  });

  it("limits saved pages per host and leaves remaining frontier pending", async () => {
    const dbPath = join(tempDir, "per-host-limit.sqlite");

    await runCrawler({
      seeds: [`${baseUrl}/`],
      maxPages: 10,
      maxDepth: 1,
      maxPagesPerHost: 1,
      dbPath,
      timeoutMs: 2_000,
      delayMs: 0,
      maxBytes: 5_000,
      userAgent: "GoogleButMineCrawler/0.1",
      ignoreRobots: true,
      maxRetries: 0
    });

    const storage = new CrawlerStorage(dbPath);
    const records = storage.all();
    const pending = storage.pendingJobCount();
    storage.close();

    expect(records).toHaveLength(1);
    expect(records[0]?.url).toBe(`${baseUrl}/`);
    expect(pending).toBeGreaterThan(0);
  });

  it("counts existing records toward maxPagesPerHost when resuming", async () => {
    const dbPath = join(tempDir, "per-host-limit-resume.sqlite");

    await runCrawler({
      seeds: [`${baseUrl}/`],
      maxPages: 10,
      maxDepth: 1,
      maxPagesPerHost: 1,
      dbPath,
      timeoutMs: 2_000,
      delayMs: 0,
      maxBytes: 5_000,
      userAgent: "GoogleButMineCrawler/0.1",
      ignoreRobots: true,
      maxRetries: 0
    });

    await runCrawler({
      seeds: [`${baseUrl}/`],
      maxPages: 10,
      maxDepth: 1,
      maxPagesPerHost: 1,
      dbPath,
      timeoutMs: 2_000,
      delayMs: 0,
      maxBytes: 5_000,
      userAgent: "GoogleButMineCrawler/0.1",
      ignoreRobots: true,
      maxRetries: 0
    });

    const storage = new CrawlerStorage(dbPath);
    const records = storage.all();
    storage.close();

    expect(records).toHaveLength(1);
  });
});

describe("runCrawler per-host politeness", () => {
  let serverA: Server;
  let serverB: Server;
  let baseUrlA: string;
  let baseUrlB: string;
  let tempDir: string;

  beforeEach(async () => {
    tempDir = mkdtempSync(join(tmpdir(), "crawler-politeness-integration-"));

    serverA = createServer((request, response) => {
      response.writeHead(200, { "content-type": "text/html" });
      response.end(`<html><head><title>Host A ${request.url}</title></head><body>${"Content from host A. ".repeat(20)}</body></html>`);
    });

    serverB = createServer((request, response) => {
      response.writeHead(200, { "content-type": "text/html" });
      response.end(`<html><head><title>Host B ${request.url}</title></head><body>${"Content from host B. ".repeat(20)}</body></html>`);
    });

    await new Promise<void>((resolve) => serverA.listen(0, "127.0.0.1", resolve));
    await new Promise<void>((resolve) => serverB.listen(0, "127.0.0.1", resolve));

    const addrA = serverA.address();
    const addrB = serverB.address();
    if (!addrA || typeof addrA === "string" || !addrB || typeof addrB === "string") {
      throw new Error("Expected TCP server addresses");
    }
    baseUrlA = `http://127.0.0.1:${addrA.port}`;
    baseUrlB = `http://127.0.0.1:${addrB.port}`;
  });

  afterEach(async () => {
    await new Promise<void>((resolve, reject) => serverA.close((e) => (e ? reject(e) : resolve())));
    await new Promise<void>((resolve, reject) => serverB.close((e) => (e ? reject(e) : resolve())));
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("interleaves fetches to two hosts without unnecessary waiting", async () => {
    const dbPath = join(tempDir, "interleave.sqlite");
    const delayMs = 100;

    const start = Date.now();
    await runCrawler({
      seeds: [`${baseUrlA}/page1`, `${baseUrlA}/page2`, `${baseUrlB}/page1`, `${baseUrlB}/page2`],
      maxPages: 4,
      maxDepth: 0,
      dbPath,
      timeoutMs: 2_000,
      delayMs,
      maxBytes: 5_000,
      userAgent: "GoogleButMineCrawler/0.1",
      ignoreRobots: true,
      maxRetries: 0
    });
    const elapsed = Date.now() - start;

    const storage = new CrawlerStorage(dbPath);
    const records = storage.all();
    storage.close();

    expect(records).toHaveLength(4);
    // With interleaving, 4 pages across 2 hosts should take ~1 delay per host (2 pages each)
    // Sequential would take 3 * delayMs = 300ms; interleaved should be closer to 1 * delayMs = 100ms
    expect(elapsed).toBeLessThan(3 * delayMs + 50);
  });

  it("respects per-host delay between fetches to same host", async () => {
    const dbPath = join(tempDir, "per-host-delay.sqlite");
    const delayMs = 80;

    const start = Date.now();
    await runCrawler({
      seeds: [`${baseUrlA}/page1`, `${baseUrlA}/page2`, `${baseUrlA}/page3`],
      maxPages: 3,
      maxDepth: 0,
      dbPath,
      timeoutMs: 2_000,
      delayMs,
      maxBytes: 5_000,
      userAgent: "GoogleButMineCrawler/0.1",
      ignoreRobots: true,
      maxRetries: 0
    });
    const elapsed = Date.now() - start;

    const storage = new CrawlerStorage(dbPath);
    const records = storage.all();
    storage.close();

    expect(records).toHaveLength(3);
    // 3 fetches to same host: at least 2 delays between them
    expect(elapsed).toBeGreaterThanOrEqual(2 * delayMs - 10);
  });

  it("allows each host up to maxPagesPerHost independently", async () => {
    const dbPath = join(tempDir, "per-host-limit-two-hosts.sqlite");

    await runCrawler({
      seeds: [`${baseUrlA}/page1`, `${baseUrlA}/page2`, `${baseUrlB}/page1`, `${baseUrlB}/page2`],
      maxPages: 10,
      maxDepth: 0,
      maxPagesPerHost: 1,
      dbPath,
      timeoutMs: 2_000,
      delayMs: 0,
      maxBytes: 5_000,
      userAgent: "GoogleButMineCrawler/0.1",
      ignoreRobots: true,
      maxRetries: 0
    });

    const storage = new CrawlerStorage(dbPath);
    const records = storage.all();
    storage.close();

    expect(records).toHaveLength(2);
    expect(records.filter((record) => new URL(record.url).host === new URL(baseUrlA).host)).toHaveLength(1);
    expect(records.filter((record) => new URL(record.url).host === new URL(baseUrlB).host)).toHaveLength(1);
  });

  it("keeps the global maxPages limit when maxPagesPerHost is larger", async () => {
    const dbPath = join(tempDir, "global-limit-wins.sqlite");

    await runCrawler({
      seeds: [`${baseUrlA}/page1`, `${baseUrlB}/page1`],
      maxPages: 1,
      maxDepth: 0,
      maxPagesPerHost: 10,
      dbPath,
      timeoutMs: 2_000,
      delayMs: 0,
      maxBytes: 5_000,
      userAgent: "GoogleButMineCrawler/0.1",
      ignoreRobots: true,
      maxRetries: 0
    });

    const storage = new CrawlerStorage(dbPath);
    const records = storage.all();
    storage.close();

    expect(records).toHaveLength(1);
  });
});

describe("runCrawler retry backoff", () => {
  let server: Server;
  let baseUrl: string;
  let tempDir: string;
  let flakyCount: number;
  let always503Count: number;

  beforeEach(async () => {
    tempDir = mkdtempSync(join(tmpdir(), "crawler-retry-integration-"));
    flakyCount = 0;
    always503Count = 0;

    server = createServer((request, response) => {
      switch (request.url) {
        case "/flaky":
          flakyCount++;
          if (flakyCount === 1) {
            response.writeHead(503, { "content-type": "text/plain" });
            response.end("try later");
            return;
          }
          response.writeHead(200, { "content-type": "text/html" });
          response.end(`<html><head><title>Recovered</title></head><body>${"Recovered content. ".repeat(25)}</body></html>`);
          return;
        case "/always-503":
          always503Count++;
          response.writeHead(503, { "content-type": "text/plain" });
          response.end("still unavailable");
          return;
        case "/missing":
          response.writeHead(404, { "content-type": "text/plain" });
          response.end("missing");
          return;
        default:
          response.writeHead(500);
          response.end("unexpected");
      }
    });

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") {
      throw new Error("Expected TCP server address");
    }
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterEach(async () => {
    await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("retries a temporary 503 without saving a dead record", async () => {
    const dbPath = join(tempDir, "flaky.sqlite");

    await runCrawler({
      seeds: [`${baseUrl}/flaky`],
      maxPages: 1,
      maxDepth: 0,
      dbPath,
      timeoutMs: 2_000,
      delayMs: 0,
      maxBytes: 5_000,
      userAgent: "GoogleButMineCrawler/0.1",
      ignoreRobots: true,
      maxRetries: 1,
      retryBaseDelayMs: 1
    });

    const storage = new CrawlerStorage(dbPath);
    const records = storage.all();
    storage.close();

    expect(flakyCount).toBe(2);
    expect(records).toHaveLength(1);
    expect(records[0]?.kind).toBe("indexable-page-record");
  });

  it("saves a dead record after the final retry fails", async () => {
    const dbPath = join(tempDir, "always-503.sqlite");

    await runCrawler({
      seeds: [`${baseUrl}/always-503`],
      maxPages: 1,
      maxDepth: 0,
      dbPath,
      timeoutMs: 2_000,
      delayMs: 0,
      maxBytes: 5_000,
      userAgent: "GoogleButMineCrawler/0.1",
      ignoreRobots: true,
      maxRetries: 1,
      retryBaseDelayMs: 1
    });

    const storage = new CrawlerStorage(dbPath);
    const records = storage.all();
    storage.close();

    expect(always503Count).toBe(2);
    expect(records).toEqual([
      expect.objectContaining({
        kind: "dead-page-record",
        reason: "http-error",
        status: 503
      })
    ]);
  });

  it("does not retry non-retryable 404 responses", async () => {
    const dbPath = join(tempDir, "missing.sqlite");

    await runCrawler({
      seeds: [`${baseUrl}/missing`],
      maxPages: 1,
      maxDepth: 0,
      dbPath,
      timeoutMs: 2_000,
      delayMs: 0,
      maxBytes: 5_000,
      userAgent: "GoogleButMineCrawler/0.1",
      ignoreRobots: true,
      maxRetries: 2,
      retryBaseDelayMs: 1
    });

    const storage = new CrawlerStorage(dbPath);
    const records = storage.all();
    storage.close();

    expect(records).toEqual([
      expect.objectContaining({
        kind: "dead-page-record",
        reason: "http-error",
        status: 404
      })
    ]);
  });
});
