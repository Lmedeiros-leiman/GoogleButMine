import { describe, expect, it } from "vitest";
import { applySingleHostPolicy } from "./policy.js";
import type { NormalizedCrawlJob } from "./types.js";

describe("applySingleHostPolicy", () => {
  it("allows jobs on the seed host", () => {
    const job = makeJob("https://example.com/page");
    expect(applySingleHostPolicy(job).kind).toBe("allowed-crawl-job");
  });

  it("rejects cross-host jobs", () => {
    const job = makeJob("https://other.example/page");
    const result = applySingleHostPolicy(job);
    expect(result.kind).toBe("rejected-crawl-job");
    expect(result).toMatchObject({ reason: "cross-host" });
  });
});

function makeJob(url: string): NormalizedCrawlJob {
  return {
    kind: "normalized-crawl-job",
    url,
    depth: 0,
    seedHost: "example.com"
  };
}
