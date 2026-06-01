import { describe, expect, it } from "vitest";
import { detectCrawlTrap } from "./crawl-traps.js";

describe("detectCrawlTrap", () => {
  it("allows normal content URLs", () => {
    expect(detectCrawlTrap("https://example.com/articles/how-to-build").kind).toBe("safe-url");
  });

  it("rejects URLs with too many query parameters", () => {
    expect(detectCrawlTrap("https://example.com/products?a=1&b=2&c=3", { maxQueryParams: 2 })).toMatchObject({
      kind: "crawl-trap-url",
      reason: "too-many-query-params"
    });
  });

  it("rejects session-like query parameters case-insensitively", () => {
    expect(detectCrawlTrap("https://example.com/catalog?PHPSESSID=abc123")).toMatchObject({
      kind: "crawl-trap-url",
      reason: "session-like-query-param"
    });
  });

  it("rejects calendar-like paths", () => {
    expect(detectCrawlTrap("https://example.com/archive/2026/05/31/story")).toMatchObject({
      kind: "crawl-trap-url",
      reason: "calendar-like-path"
    });
  });

  it("rejects repeated path segments", () => {
    expect(detectCrawlTrap("https://example.com/tag/news/tag/latest/tag")).toMatchObject({
      kind: "crawl-trap-url",
      reason: "repeated-path-segment"
    });
  });

  it("rejects search URLs with query terms", () => {
    expect(detectCrawlTrap("https://example.com/search?q=anything")).toMatchObject({
      kind: "crawl-trap-url",
      reason: "search-url"
    });
  });

  it("rejects very deep paths", () => {
    expect(detectCrawlTrap("https://example.com/a/b/c/d", { maxUrlDepth: 3 })).toMatchObject({
      kind: "crawl-trap-url",
      reason: "too-deep-path"
    });
  });
});
