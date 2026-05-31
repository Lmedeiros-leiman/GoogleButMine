import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCrawler } from "./runner.js";
import { CrawlerStorage } from "./storage.js";

describe("robots.txt policy", () => {
  let server: Server;
  let baseUrl: string;
  let tempDir: string;
  let robotsFetchCount: number;

  function createTestServer(robotsHandler: (req: IncomingMessage, res: ServerResponse) => void) {
    robotsFetchCount = 0;
    server = createServer((req, res) => {
      if (req.url === "/robots.txt") {
        robotsFetchCount++;
        robotsHandler(req, res);
        return;
      }

      switch (req.url) {
        case "/":
          res.writeHead(200, { "content-type": "text/html" });
          res.end(`<html><body>${"Home content. ".repeat(25)}<a href="/allowed">Allowed</a><a href="/blocked">Blocked</a></body></html>`);
          break;
        case "/allowed":
          res.writeHead(200, { "content-type": "text/html" });
          res.end(`<html><body>${"Allowed page content. ".repeat(25)}</body></html>`);
          break;
        case "/blocked":
          res.writeHead(200, { "content-type": "text/html" });
          res.end(`<html><body>${"Blocked page content. ".repeat(25)}</body></html>`);
          break;
        default:
          res.writeHead(404);
          res.end("not found");
      }
    });
  }

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), "crawler-robots-test-"));
  });

  afterEach(async () => {
    if (server) {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    }
    rmSync(tempDir, { recursive: true, force: true });
  });

  async function startServer(): Promise<string> {
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", resolve);
    });
    const address = server.address();
    if (!address || typeof address === "string") {
      throw new Error("Expected TCP server address");
    }
    return `http://127.0.0.1:${address.port}`;
  }

  it("does not fetch disallowed paths", async () => {
    createTestServer((_req, res) => {
      res.writeHead(200, { "content-type": "text/plain" });
      res.end("User-agent: *\nDisallow: /blocked\n");
    });
    baseUrl = await startServer();
    const dbPath = join(tempDir, "robots-disallowed.sqlite");

    await runCrawler({
      seeds: [`${baseUrl}/`],
      maxPages: 10,
      maxDepth: 1,
      dbPath,
      timeoutMs: 2_000,
      delayMs: 0,
      maxBytes: 5_000,
      userAgent: "GoogleButMineCrawler/0.1",
      ignoreRobots: false
    });

    const storage = new CrawlerStorage(dbPath);
    const records = storage.all();
    storage.close();

    expect(records.some((r) => r.url === `${baseUrl}/blocked`)).toBe(false);
    expect(records.some((r) => r.url === `${baseUrl}/`)).toBe(true);
    expect(records.some((r) => r.url === `${baseUrl}/allowed`)).toBe(true);
  });

  it("records robots skips in crawl_attempts", async () => {
    createTestServer((_req, res) => {
      res.writeHead(200, { "content-type": "text/plain" });
      res.end("User-agent: *\nDisallow: /blocked\n");
    });
    baseUrl = await startServer();
    const dbPath = join(tempDir, "robots-attempts.sqlite");

    await runCrawler({
      seeds: [`${baseUrl}/`],
      maxPages: 10,
      maxDepth: 1,
      dbPath,
      timeoutMs: 2_000,
      delayMs: 0,
      maxBytes: 5_000,
      userAgent: "GoogleButMineCrawler/0.1",
      ignoreRobots: false
    });

    const storage = new CrawlerStorage(dbPath);
    const summary = storage.inspectSummary(10);
    storage.close();

    const robotsAttempts = summary.attempts.recent.filter((a) => a.recordKind === "robots-disallowed");
    expect(robotsAttempts.length).toBeGreaterThanOrEqual(1);
    expect(robotsAttempts[0]?.url).toBe(`${baseUrl}/blocked`);
  });

  it("allows all paths when robots.txt returns 404", async () => {
    createTestServer((_req, res) => {
      res.writeHead(404);
      res.end("not found");
    });
    baseUrl = await startServer();
    const dbPath = join(tempDir, "robots-404.sqlite");

    await runCrawler({
      seeds: [`${baseUrl}/`],
      maxPages: 10,
      maxDepth: 1,
      dbPath,
      timeoutMs: 2_000,
      delayMs: 0,
      maxBytes: 5_000,
      userAgent: "GoogleButMineCrawler/0.1",
      ignoreRobots: false
    });

    const storage = new CrawlerStorage(dbPath);
    const records = storage.all();
    storage.close();

    expect(records.some((r) => r.url === `${baseUrl}/`)).toBe(true);
    expect(records.some((r) => r.url === `${baseUrl}/allowed`)).toBe(true);
    expect(records.some((r) => r.url === `${baseUrl}/blocked`)).toBe(true);
  });

  it("blocks host when robots.txt returns 500", async () => {
    createTestServer((_req, res) => {
      res.writeHead(500);
      res.end("server error");
    });
    baseUrl = await startServer();
    const dbPath = join(tempDir, "robots-500.sqlite");

    await runCrawler({
      seeds: [`${baseUrl}/`],
      maxPages: 10,
      maxDepth: 1,
      dbPath,
      timeoutMs: 2_000,
      delayMs: 0,
      maxBytes: 5_000,
      userAgent: "GoogleButMineCrawler/0.1",
      ignoreRobots: false
    });

    const storage = new CrawlerStorage(dbPath);
    const records = storage.all();
    storage.close();

    expect(records).toHaveLength(0);
  });

  it("fetches robots.txt only once per host", async () => {
    createTestServer((_req, res) => {
      res.writeHead(200, { "content-type": "text/plain" });
      res.end("User-agent: *\nDisallow: /blocked\n");
    });
    baseUrl = await startServer();
    const dbPath = join(tempDir, "robots-cache.sqlite");

    await runCrawler({
      seeds: [`${baseUrl}/`],
      maxPages: 10,
      maxDepth: 1,
      dbPath,
      timeoutMs: 2_000,
      delayMs: 0,
      maxBytes: 5_000,
      userAgent: "GoogleButMineCrawler/0.1",
      ignoreRobots: false
    });

    expect(robotsFetchCount).toBe(1);
  });

  it("respects user-agent specific rules", async () => {
    createTestServer((_req, res) => {
      res.writeHead(200, { "content-type": "text/plain" });
      res.end("User-agent: GoogleButMineCrawler\nDisallow: /blocked\n\nUser-agent: *\nDisallow:\n");
    });
    baseUrl = await startServer();
    const dbPath = join(tempDir, "robots-ua.sqlite");

    await runCrawler({
      seeds: [`${baseUrl}/`],
      maxPages: 10,
      maxDepth: 1,
      dbPath,
      timeoutMs: 2_000,
      delayMs: 0,
      maxBytes: 5_000,
      userAgent: "GoogleButMineCrawler/0.1",
      ignoreRobots: false
    });

    const storage = new CrawlerStorage(dbPath);
    const records = storage.all();
    storage.close();

    expect(records.some((r) => r.url === `${baseUrl}/blocked`)).toBe(false);
    expect(records.some((r) => r.url === `${baseUrl}/allowed`)).toBe(true);
  });

  it("ignores robots.txt when --ignore-robots is true", async () => {
    createTestServer((_req, res) => {
      res.writeHead(200, { "content-type": "text/plain" });
      res.end("User-agent: *\nDisallow: /\n");
    });
    baseUrl = await startServer();
    const dbPath = join(tempDir, "robots-ignore.sqlite");

    await runCrawler({
      seeds: [`${baseUrl}/`],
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
    storage.close();

    expect(records.length).toBeGreaterThan(0);
    expect(records.some((r) => r.url === `${baseUrl}/`)).toBe(true);
  });
});
