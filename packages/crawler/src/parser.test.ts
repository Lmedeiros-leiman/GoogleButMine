import { describe, expect, it } from "vitest";
import { decideCanonicalUrl, htmlResponseToParsedPage, parseHtml } from "./parser.js";
import type { HtmlResponse } from "./types.js";

describe("parseHtml", () => {
  it("extracts normalized titles and absolute links", () => {
    const parsed = parseHtml(makeHtmlResponse(`
      <html>
        <head><title>  Hello   Search  </title></head>
        <body>
          <a href="/one">One</a>
          <a href="https://example.com/two#fragment">Two</a>
          <a href="mailto:test@example.com">Email</a>
        </body>
      </html>
    `));

    expect(parsed.title).toBe("Hello Search");
    expect(parsed.links).toEqual(["https://example.com/one", "https://example.com/two"]);
  });

  it("extracts visible text, headings, canonical URL, and robots directives", () => {
    const parsed = parseHtml(makeHtmlResponse(`
      <html>
        <head>
          <link rel="canonical" href="/canonical" />
          <meta name="robots" content="noindex, nofollow" />
          <script>secret()</script>
          <style>.hidden { display: none }</style>
        </head>
        <body>
          <h1>Main Heading</h1>
          Useful page text.
        </body>
      </html>
    `));

    expect(parsed.visibleText).toContain("Main Heading Useful page text.");
    expect(parsed.visibleText).not.toContain("secret");
    expect(parsed.headings).toEqual(["Main Heading"]);
    expect(parsed.canonicalUrl).toBe("https://example.com/canonical");
    expect(parsed.robotsDirectives).toEqual(["noindex", "nofollow"]);
  });
});

describe("htmlResponseToParsedPage", () => {
  it("returns a parsed HTML page with nullable title", () => {
    const page = htmlResponseToParsedPage(makeHtmlResponse("<main>No title here</main>"));
    expect(page.kind).toBe("parsed-html-page");
    expect(page.title).toBeNull();
  });

  it("marks pages as canonical primary when canonical is absent", () => {
    const page = htmlResponseToParsedPage(makeHtmlResponse("<main>No canonical here</main>"));
    expect(page.canonicalDecision).toEqual({
      kind: "canonical-primary",
      url: "https://example.com/"
    });
  });

  it("normalizes absolute canonical URLs and marks duplicates", () => {
    const page = htmlResponseToParsedPage(makeHtmlResponse(
      `<html><head><link rel="canonical" href="https://EXAMPLE.com/canonical/?b=2&a=1&utm_source=x" /></head></html>`
    ));

    expect(page.canonicalUrl).toBe("https://example.com/canonical?a=1&b=2");
    expect(page.canonicalDecision).toEqual({
      kind: "canonical-duplicate",
      url: "https://example.com/",
      canonicalUrl: "https://example.com/canonical?a=1&b=2"
    });
  });

  it("marks pages as canonical primary when canonical normalizes to the requested URL", () => {
    expect(decideCanonicalUrl("https://example.com/path?b=2&a=1", "https://EXAMPLE.com/path/?a=1&b=2#section")).toEqual({
      kind: "canonical-primary",
      url: "https://example.com/path?a=1&b=2"
    });
  });
});

function makeHtmlResponse(body: string): HtmlResponse {
  return {
    kind: "html-response",
    requestedUrl: "https://example.com",
    finalUrl: "https://example.com",
    fetchedAt: "2026-05-31T00:00:00.000Z",
    status: 200,
    contentType: "text/html",
    body
  };
}
