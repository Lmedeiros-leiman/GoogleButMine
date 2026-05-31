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

  it("rejects unsupported protocols", () => {
    expect(normalizeUrl("mailto:test@example.com")).toBeNull();
  });
});

describe("resolveLink", () => {
  it("resolves relative links against the final page URL", () => {
    expect(resolveLink("/about", "https://example.com/docs/page")).toBe("https://example.com/about");
  });
});
