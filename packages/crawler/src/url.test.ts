import { describe, expect, it } from "vitest";
import { normalizeUrl, resolveLink } from "./url.js";

describe("normalizeUrl", () => {
  it("normalizes HTTP URLs for crawler deduplication", () => {
    expect(normalizeUrl("https://example.com:443/path/#section")).toBe("https://example.com/path");
    expect(normalizeUrl("https://example.com/path/")).toBe("https://example.com/path");
  });

  it("removes common tracking query parameters", () => {
    expect(normalizeUrl("https://example.com/path?utm_source=x&ok=1&fbclid=y&gclid=z")).toBe("https://example.com/path?ok=1");
  });

  it("removes session and empty query parameters", () => {
    expect(normalizeUrl("https://example.com/path?sid=abc&empty=&ok=1&PHPSESSID=xyz&JSESSIONID=123")).toBe(
      "https://example.com/path?ok=1"
    );
  });

  it("sorts query parameters while preserving meaningful values", () => {
    expect(normalizeUrl("https://example.com/path?b=2&a=2&a=1&q=search")).toBe(
      "https://example.com/path?a=1&a=2&b=2&q=search"
    );
  });

  it("normalizes equivalent query order to the same URL", () => {
    expect(normalizeUrl("https://example.com/path?b=2&a=1")).toBe(normalizeUrl("https://example.com/path?a=1&b=2"));
  });

  it("lowercases hosts", () => {
    expect(normalizeUrl("https://EXAMPLE.com/Path")).toBe("https://example.com/Path");
  });

  it("rejects unsupported protocols", () => {
    expect(normalizeUrl("mailto:test@example.com")).toBeNull();
  });
});

describe("resolveLink", () => {
  it("resolves relative links against the final page URL", () => {
    expect(resolveLink("/about", "https://example.com/docs/page")).toBe("https://example.com/about");
  });
});
