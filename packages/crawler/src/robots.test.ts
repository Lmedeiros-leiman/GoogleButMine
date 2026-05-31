import { createServer, type Server } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { RobotsCache } from "./robots.js";
import { CrawlerStorage } from "./storage.js";

describe("RobotsCache", () => {
  let server: Server;
  let baseUrl: string;
  let tempDir: string;
  let storage: CrawlerStorage;
  let fetchCount: number;

  beforeEach(async () => {
    tempDir = mkdtempSync(join(tmpdir(), "crawler-robots-cache-test-"));
    fetchCount = 0;

    server = createServer((req, res) => {
      if (req.url === "/robots.txt") {
        fetchCount++;
        res.writeHead(200, { "content-type": "text/plain" });
        res.end("User-agent: *\nDisallow: /secret\nAllow: /secret/public\n");
        return;
      }
      res.writeHead(404);
      res.end();
    });

    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", resolve);
    });

    const address = server.address();
    if (!address || typeof address === "string") {
      throw new Error("Expected TCP server address");
    }
    baseUrl = `http://127.0.0.1:${address.port}`;
    storage = new CrawlerStorage(join(tempDir, "test.sqlite"));
  });

  afterEach(async () => {
    storage.close();
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("returns robots-allowed for allowed paths", async () => {
    const cache = new RobotsCache(storage, { timeoutMs: 2_000, userAgent: "GoogleButMineCrawler/0.1" });
    const result = await cache.checkUrl(`${baseUrl}/page`);
    expect(result).toEqual({ kind: "robots-allowed", url: `${baseUrl}/page` });
  });

  it("returns robots-disallowed for blocked paths", async () => {
    const cache = new RobotsCache(storage, { timeoutMs: 2_000, userAgent: "GoogleButMineCrawler/0.1" });
    const result = await cache.checkUrl(`${baseUrl}/secret/file`);
    expect(result.kind).toBe("robots-disallowed");
    if (result.kind === "robots-disallowed") {
      expect(result.rule).toBe("/secret");
    }
  });

  it("respects Allow overriding Disallow with longer match", async () => {
    const cache = new RobotsCache(storage, { timeoutMs: 2_000, userAgent: "GoogleButMineCrawler/0.1" });
    const result = await cache.checkUrl(`${baseUrl}/secret/public/page`);
    expect(result.kind).toBe("robots-allowed");
  });

  it("caches result and does not re-fetch for same host", async () => {
    const cache = new RobotsCache(storage, { timeoutMs: 2_000, userAgent: "GoogleButMineCrawler/0.1" });
    await cache.checkUrl(`${baseUrl}/page1`);
    await cache.checkUrl(`${baseUrl}/page2`);
    await cache.checkUrl(`${baseUrl}/secret`);
    expect(fetchCount).toBe(1);
  });

  it("persists policy to storage for cross-run caching", async () => {
    const cache1 = new RobotsCache(storage, { timeoutMs: 2_000, userAgent: "GoogleButMineCrawler/0.1" });
    await cache1.checkUrl(`${baseUrl}/page`);

    const cache2 = new RobotsCache(storage, { timeoutMs: 2_000, userAgent: "GoogleButMineCrawler/0.1" });
    const result = await cache2.checkUrl(`${baseUrl}/secret`);
    expect(result.kind).toBe("robots-disallowed");
    expect(fetchCount).toBe(1);
  });

  it("returns robots-unavailable when fetch times out", async () => {
    const slowServer = createServer((_req, _res) => {
      // Never respond
    });

    await new Promise<void>((resolve) => {
      slowServer.listen(0, "127.0.0.1", resolve);
    });
    const slowAddress = slowServer.address();
    if (!slowAddress || typeof slowAddress === "string") {
      throw new Error("Expected TCP address");
    }
    const slowUrl = `http://127.0.0.1:${slowAddress.port}`;

    const cache = new RobotsCache(storage, { timeoutMs: 100, userAgent: "GoogleButMineCrawler/0.1" });
    const result = await cache.checkUrl(`${slowUrl}/page`);
    expect(result.kind).toBe("robots-unavailable");

    await new Promise<void>((resolve, reject) => {
      slowServer.close((err) => (err ? reject(err) : resolve()));
    });
  });
});
