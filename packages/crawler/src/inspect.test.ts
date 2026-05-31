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
    examples: {
      byKind: {}
    },
    ...overrides
  };
}
