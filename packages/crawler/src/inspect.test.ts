import { describe, expect, it } from "vitest";
import { formatInspectSummary } from "./inspect.js";
import type { CrawlerInspectSummary } from "./types.js";

describe("formatInspectSummary", () => {
  it("renders empty totals without failing", () => {
    const output = formatInspectSummary(makeSummary());

    expect(output).toContain("Crawler DB: test.sqlite");
    expect(output).toContain("Records");
    expect(output).toContain("total: 0");
    expect(output).toContain("no jobs");
    expect(output).toContain("Hosts");
    expect(output).toContain("no hosts");
    expect(output).toContain("no examples");
  });

  it("renders counts and examples", () => {
    const output = formatInspectSummary(
      makeSummary({
        records: {
          total: 2,
          byKind: [{ kind: "indexable-page-record", count: 2 }]
        },
        examples: {
          byKind: {
            "indexable-page-record": [{ url: "https://example.com", title: "Example" }]
          }
        }
      })
    );

    expect(output).toContain("indexable-page-record: 2");
    expect(output).toContain('https://example.com title="Example"');
  });

  it("renders host summaries", () => {
    const output = formatInspectSummary(
      makeSummary({
        hosts: [
          {
            host: "example.com",
            records: 2,
            pendingJobs: 1,
            visitedJobs: 1,
            attempts: 2,
            indexableRecords: 1,
            deadRecords: 1
          }
        ]
      })
    );

    expect(output).toContain("Hosts");
    expect(output).toContain("example.com records=2 pending=1 visited=1 attempts=2 indexable=1 dead=1");
  });

  it("limits host summaries by default and renders all when requested", () => {
    const hosts = Array.from({ length: 11 }, (_, index) => ({
      host: `host-${index}.example`,
      records: 1,
      pendingJobs: 0,
      visitedJobs: 0,
      attempts: 0,
      indexableRecords: 0,
      deadRecords: 0
    }));

    expect(formatInspectSummary(makeSummary({ hosts }))).not.toContain("host-10.example");
    expect(formatInspectSummary(makeSummary({ hosts }), { showAllHosts: true })).toContain("host-10.example");
  });

  it("renders crawl skip counts and recent skips", () => {
    const output = formatInspectSummary(
      makeSummary({
        skips: {
          total: 1,
          byReason: [{ reason: "search-url", count: 1 }],
          recent: [
            {
              url: "https://example.com/search?q=test",
              reason: "search-url",
              sourceUrl: "https://example.com",
              createdAt: "2026-05-31T00:00:00.000Z"
            }
          ]
        }
      })
    );

    expect(output).toContain("Skips");
    expect(output).toContain("search-url: 1");
    expect(output).toContain("2026-05-31T00:00:00.000Z search-url https://example.com/search?q=test from=https://example.com");
  });
});

function makeSummary(overrides: Partial<CrawlerInspectSummary> = {}): CrawlerInspectSummary {
  return {
    dbPath: "test.sqlite",
    records: {
      total: 0,
      byKind: []
    },
    frontier: {
      byStatus: []
    },
    attempts: {
      total: 0,
      recent: []
    },
    skips: {
      total: 0,
      byReason: [],
      recent: []
    },
    examples: {
      byKind: {}
    },
    hosts: [],
    ...overrides
  };
}
