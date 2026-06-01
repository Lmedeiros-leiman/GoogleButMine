# 006: Crawl Trap Detection

## Goal

Avoid wasting crawl budget on URL patterns likely to generate infinite or low-value spaces.

## Current State

The crawler removes common tracking query params but does not detect calendars, session IDs, faceted filters, or explosive query combinations.

## Proposed Behavior

Add a deterministic trap detector before enqueueing links. If a URL matches a trap heuristic, skip it and record the reason for inspection.

Initial heuristics:

- excessive query parameter count;
- session-like params such as `session`, `sid`, `phpsessid`;
- calendar-like paths with many date segments;
- repeated path segments;
- search URLs such as `/search?q=...`;
- very deep paths.

## Types / Interfaces

Add:

```ts
type CrawlTrapDecision =
  | { kind: "safe-url"; url: string }
  | { kind: "crawl-trap-url"; url: string; reason: string };
```

The detector should be pure and unit-tested.

## Storage Changes

Add `crawl_skips` table:

- `url`
- `reason`
- `source_url`
- `created_at`

This table can also later store robots and host-cap skips.

## CLI Changes

Add optional tuning:

```bash
--max-url-depth 12
--max-query-params 8
```

Defaults should be conservative enough for general use.

## Test Plan

- Unit tests for every trap heuristic.
- Integration test that trap URLs are not enqueued.
- Inspect test showing skip counts by reason once inspect-host work exists.

## Acceptance Criteria

- Obvious trap URLs do not enter `crawl_jobs`.
- Safe normal content URLs still enqueue.
- Skips are inspectable from SQLite.

## Out Of Scope

- ML or AI-based trap detection.
- Site-specific custom trap rules.
- Rendering JavaScript to detect traps.
