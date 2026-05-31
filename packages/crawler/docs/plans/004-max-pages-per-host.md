# 004: Max Pages Per Host

## Goal

Prevent one large domain from consuming the entire crawl budget.

## Current State

The crawler has a global `--max-pages`, but no per-host page limit.

## Proposed Behavior

Add a per-host cap. Once a host reaches the cap, pending jobs for that host should stop being selected. New links from that host should not be enqueued.

The cap counts saved `PageRecord`s, including dead and non-indexable records, because each one represents crawl effort spent.

## Types / Interfaces

Add to crawl options:

```ts
maxPagesPerHost: number | null;
```

Host counts can be derived from record URLs initially.

## Storage Changes

No schema change required for a first implementation. If performance becomes an issue, add `host` as an indexed column to `page_records`.

## CLI Changes

Add:

```bash
--max-pages-per-host 100
```

Use `0` or omit the flag to mean no per-host cap only if that convention is documented in CLI help.

## Test Plan

- Unit test host extraction from URLs.
- Integration test where a host with many links stops after the configured cap.
- Integration test confirming another host can still be crawled after one host hits the cap.

## Acceptance Criteria

- Host cap is enforced before fetching extra pages.
- Cap enforcement survives restart with the same SQLite DB.
- Global `--max-pages` remains authoritative across all hosts.

## Out Of Scope

- Separate caps by record kind.
- Priority queues by host quality.
- Dynamic host budgets.
