import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadSeedsFromFile, parseSeedLine } from "./seeds.js";

describe("parseSeedLine", () => {
  it("parses a full URL", () => {
    const result = parseSeedLine("https://example.com/path");
    expect(result).toEqual({ raw: "https://example.com/path", normalizedUrl: "https://example.com/path" });
  });

  it("normalizes a bare domain to https://domain/", () => {
    const result = parseSeedLine("example.com");
    expect(result).toEqual({ raw: "example.com", normalizedUrl: "https://example.com/" });
  });

  it("normalizes a bare domain with path", () => {
    const result = parseSeedLine("example.com/page");
    expect(result).toEqual({ raw: "example.com/page", normalizedUrl: "https://example.com/page" });
  });

  it("returns null for blank line", () => {
    expect(parseSeedLine("")).toBeNull();
    expect(parseSeedLine("   ")).toBeNull();
  });

  it("returns null for comment lines", () => {
    expect(parseSeedLine("# this is a comment")).toBeNull();
    expect(parseSeedLine("  # indented comment")).toBeNull();
  });

  it("returns null for invalid input", () => {
    expect(parseSeedLine("not a url!!!")).toBeNull();
  });

  it("returns null for non-http protocols", () => {
    expect(parseSeedLine("ftp://example.com")).toBeNull();
    expect(parseSeedLine("mailto:test@example.com")).toBeNull();
  });

  it("strips trailing whitespace from raw", () => {
    const result = parseSeedLine("  example.com  ");
    expect(result?.raw).toBe("example.com");
  });
});

describe("loadSeedsFromFile", () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), "seeds-test-"));
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("loads valid seeds and skips blank lines and comments", () => {
    const file = join(tempDir, "seeds.txt");
    writeFileSync(file, [
      "example.com",
      "# this is a comment",
      "",
      "https://another.com/page",
      "  ",
    ].join("\n"));

    const { seeds, skippedCount } = loadSeedsFromFile(file);
    expect(seeds).toHaveLength(2);
    expect(seeds[0]?.normalizedUrl).toBe("https://example.com/");
    expect(seeds[1]?.normalizedUrl).toBe("https://another.com/page");
    expect(skippedCount).toBe(0);
  });

  it("counts invalid lines in skippedCount", () => {
    const file = join(tempDir, "seeds.txt");
    writeFileSync(file, [
      "example.com",
      "not a url!!!",
      "ftp://invalid.com",
    ].join("\n"));

    const { seeds, skippedCount } = loadSeedsFromFile(file);
    expect(seeds).toHaveLength(1);
    expect(skippedCount).toBe(2);
  });

  it("returns empty seeds for a file with only comments and blanks", () => {
    const file = join(tempDir, "seeds.txt");
    writeFileSync(file, "# comment\n\n   \n");

    const { seeds, skippedCount } = loadSeedsFromFile(file);
    expect(seeds).toHaveLength(0);
    expect(skippedCount).toBe(0);
  });
});
