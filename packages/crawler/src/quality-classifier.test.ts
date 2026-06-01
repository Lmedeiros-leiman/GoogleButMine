import { describe, expect, it } from "vitest";
import { classifyPageQuality } from "./quality-classifier.js";
import type { ParsedHtmlPage } from "./types.js";

describe("classifyPageQuality", () => {
  it("classifies useful pages as indexable", () => {
    expect(classifyPageQuality(makePage({ visibleText: "Useful ".repeat(80), textLength: 560 })).kind).toBe(
      "indexable-page-record"
    );
  });

  it("classifies login pages from form signals", () => {
    const result = classifyPageQuality(makePage({ formSignals: ["password-input"] }));
    expect(result.kind).toBe("login-page-record");
    expect(result).toMatchObject({ signals: ["password-input"] });
  });

  it("classifies low-content pages", () => {
    expect(classifyPageQuality(makePage({ visibleText: "Tiny", textLength: 4 })).kind).toBe("low-content-page-record");
  });

  it("classifies soft errors", () => {
    expect(classifyPageQuality(makePage({ title: "404 Not Found", visibleText: "Page not found", textLength: 14 })).kind).toBe(
      "soft-error-page-record"
    );
  });

  it("classifies noindex pages before other quality signals", () => {
    expect(classifyPageQuality(makePage({ robotsDirectives: ["noindex"], visibleText: "404", textLength: 3 })).kind).toBe(
      "noindex-page-record"
    );
  });

  it("preserves canonical decisions on classified records", () => {
    const result = classifyPageQuality(makePage({
      canonicalUrl: "https://example.com/canonical",
      canonicalDecision: {
        kind: "canonical-duplicate",
        url: "https://example.com",
        canonicalUrl: "https://example.com/canonical"
      }
    }));

    expect(result.canonicalDecision).toEqual({
      kind: "canonical-duplicate",
      url: "https://example.com",
      canonicalUrl: "https://example.com/canonical"
    });
  });
});

function makePage(overrides: Partial<ParsedHtmlPage> = {}): ParsedHtmlPage {
  return {
    kind: "parsed-html-page",
    url: "https://example.com",
    finalUrl: "https://example.com",
    fetchedAt: "2026-05-31T00:00:00.000Z",
    status: 200,
    contentType: "text/html",
    title: "Example",
    links: [],
    visibleText: "Useful ".repeat(80),
    textLength: 560,
    headings: [],
    canonicalUrl: null,
    canonicalDecision: {
      kind: "canonical-primary",
      url: "https://example.com"
    },
    robotsDirectives: [],
    formSignals: [],
    ...overrides
  };
}
