import { describe, expect, it } from "vitest";
import { UrlFrontier } from "./frontier.js";

describe("UrlFrontier", () => {
  it("deduplicates queued and visited URLs", () => {
    const frontier = new UrlFrontier();

    expect(frontier.enqueue(makeJob("https://example.com/path#one"))).toBe(true);
    expect(frontier.enqueue(makeJob("https://example.com/path#two"))).toBe(false);
    expect(frontier.size).toBe(1);

    const next = frontier.next();
    expect(next?.url).toBe("https://example.com/path");
    expect(frontier.enqueue(makeJob("https://example.com/path"))).toBe(false);
    expect(frontier.hasVisited("https://example.com/path#three")).toBe(true);
  });
});

function makeJob(url: string) {
  return {
    kind: "crawl-job" as const,
    url,
    depth: 0,
    seedHost: "example.com"
  };
}
