import { describe, expect, it } from "vitest";
import { parseRobotsTxt, isPathAllowed } from "./robots-parser.js";

describe("parseRobotsTxt", () => {
  it("returns empty rules for empty body", () => {
    const rules = parseRobotsTxt("", "GoogleButMineCrawler/0.1");
    expect(rules).toEqual({ allows: [], disallows: [] });
  });

  it("parses wildcard user-agent group", () => {
    const body = `
User-agent: *
Disallow: /private
Disallow: /admin
Allow: /admin/public
`;
    const rules = parseRobotsTxt(body, "GoogleButMineCrawler/0.1");
    expect(rules.disallows).toEqual(["/private", "/admin"]);
    expect(rules.allows).toEqual(["/admin/public"]);
  });

  it("matches specific user-agent over wildcard", () => {
    const body = `
User-agent: *
Disallow: /

User-agent: GoogleButMineCrawler
Disallow: /secret
Allow: /
`;
    const rules = parseRobotsTxt(body, "GoogleButMineCrawler/0.1");
    expect(rules.disallows).toEqual(["/secret"]);
    expect(rules.allows).toEqual(["/"]);
  });

  it("is case-insensitive for user-agent matching", () => {
    const body = `
User-agent: googlebutminecrawler
Disallow: /blocked
`;
    const rules = parseRobotsTxt(body, "GoogleButMineCrawler/0.1");
    expect(rules.disallows).toEqual(["/blocked"]);
  });

  it("ignores comments", () => {
    const body = `
# This is a comment
User-agent: * # all bots
Disallow: /private # no access
`;
    const rules = parseRobotsTxt(body, "GoogleButMineCrawler/0.1");
    expect(rules.disallows).toEqual(["/private"]);
  });

  it("handles multiple user-agent lines for one group", () => {
    const body = `
User-agent: BotA
User-agent: GoogleButMineCrawler
Disallow: /restricted
`;
    const rules = parseRobotsTxt(body, "GoogleButMineCrawler/0.1");
    expect(rules.disallows).toEqual(["/restricted"]);
  });

  it("treats empty Disallow as no restriction", () => {
    const body = `
User-agent: *
Disallow:
`;
    const rules = parseRobotsTxt(body, "GoogleButMineCrawler/0.1");
    expect(rules.disallows).toEqual([]);
  });

  it("falls back to wildcard when specific agent not found", () => {
    const body = `
User-agent: OtherBot
Disallow: /other

User-agent: *
Disallow: /general
`;
    const rules = parseRobotsTxt(body, "GoogleButMineCrawler/0.1");
    expect(rules.disallows).toEqual(["/general"]);
  });
});

describe("isPathAllowed", () => {
  it("allows all paths when no disallow rules", () => {
    const result = isPathAllowed({ allows: [], disallows: [] }, "/anything");
    expect(result.allowed).toBe(true);
  });

  it("disallows matching path prefix", () => {
    const rules = { allows: [], disallows: ["/private"] };
    expect(isPathAllowed(rules, "/private").allowed).toBe(false);
    expect(isPathAllowed(rules, "/private/page").allowed).toBe(false);
    expect(isPathAllowed(rules, "/public").allowed).toBe(true);
  });

  it("disallow / blocks everything", () => {
    const rules = { allows: [], disallows: ["/"] };
    expect(isPathAllowed(rules, "/").allowed).toBe(false);
    expect(isPathAllowed(rules, "/anything").allowed).toBe(false);
  });

  it("allow overrides disallow with longer match", () => {
    const rules = { allows: ["/admin/public"], disallows: ["/admin"] };
    expect(isPathAllowed(rules, "/admin").allowed).toBe(false);
    expect(isPathAllowed(rules, "/admin/private").allowed).toBe(false);
    expect(isPathAllowed(rules, "/admin/public").allowed).toBe(true);
    expect(isPathAllowed(rules, "/admin/public/page").allowed).toBe(true);
  });

  it("supports wildcard * in patterns", () => {
    const rules = { allows: [], disallows: ["/private/*/secret"] };
    expect(isPathAllowed(rules, "/private/foo/secret").allowed).toBe(false);
    expect(isPathAllowed(rules, "/private/bar/secret/deep").allowed).toBe(false);
    expect(isPathAllowed(rules, "/private/foo/public").allowed).toBe(true);
  });

  it("supports $ end-of-string anchor", () => {
    const rules = { allows: [], disallows: ["/*.pdf$"] };
    expect(isPathAllowed(rules, "/doc.pdf").allowed).toBe(false);
    expect(isPathAllowed(rules, "/doc.pdf?v=1").allowed).toBe(true);
    expect(isPathAllowed(rules, "/doc.pdfx").allowed).toBe(true);
  });

  it("longest match wins between allow and disallow", () => {
    const rules = { allows: ["/path/page"], disallows: ["/path"] };
    expect(isPathAllowed(rules, "/path").allowed).toBe(false);
    expect(isPathAllowed(rules, "/path/page").allowed).toBe(true);
  });

  it("returns the matched rule", () => {
    const rules = { allows: [], disallows: ["/blocked"] };
    const result = isPathAllowed(rules, "/blocked/page");
    expect(result.allowed).toBe(false);
    expect(result.matchedRule).toBe("/blocked");
  });
});
