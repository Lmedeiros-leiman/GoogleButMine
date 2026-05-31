# 002: Robots.txt Policy

**Status: Implemented**

## Goal

Respect host-level crawl rules from `robots.txt` before fetching pages from a domain.

## Current State

Implemented. The crawler fetches and caches `robots.txt` per host before crawling, enforcing `Allow`/`Disallow` rules with wildcard and `$` anchor support.

## Proposed Behavior

Before fetching an allowed crawl job, load the host's `robots.txt`, cache the parsed result, and decide whether the job URL is allowed for this crawler's user agent.

If `robots.txt` is unavailable because of timeout, DNS, or `5xx`, use a conservative temporary block for that host during the current run. If it returns `404`, treat the host as having no robots policy.

## Types / Interfaces

Add typed policy outcomes:

```ts
type RobotsPolicyResult =
  | { kind: "robots-allowed"; url: string }
  | { kind: "robots-disallowed"; url: string; rule: string }
  | { kind: "robots-unavailable"; url: string; reason: string };
```

Represent skipped pages explicitly in attempts or inspect data, but do not create `PageRecord`s for pages that were never fetched.

## Storage Changes

Add a `robots_policies` table:

- `host`
- `fetched_at`
- `status`
- `body`
- `parsed_json`
- `expires_at`

## CLI Changes

Add:

```bash
--user-agent GoogleButMineCrawler/0.1
--ignore-robots false
```

`--ignore-robots` should exist for local experiments but default to false.

## Test Plan

- Unit tests for parser behavior with `Allow`, `Disallow`, wildcard, and user-agent groups.
- Integration test where `/blocked` is disallowed and never fetched.
- Integration test where missing robots file allows crawl.
- Inspect output should make robots skips visible.

## Acceptance Criteria

- Disallowed paths are not fetched.
- `robots.txt` is fetched at most once per host per cache window.
- Missing `robots.txt` does not block the host.
- Existing meta robots behavior still works after fetch.

## Out Of Scope

- Sitemap parsing.
- Full RFC edge-case compliance beyond common robots behavior.
- Distributed robots cache.

## Implementation Notes

Files added:
- `src/robots-parser.ts` — pure parser: `User-agent` groups, `Allow`/`Disallow`, `*` wildcard, `$` anchor, longest-match-wins.
- `src/robots.ts` — `RobotsCache` class: in-memory + SQLite caching, TTL from `Cache-Control: max-age` (default 24h, 30min for failures, cap 7d).
- `src/robots-parser.test.ts` — 16 unit tests.
- `src/robots.test.ts` — 6 cache unit tests.
- `src/robots.integration.test.ts` — 7 end-to-end tests.

Files modified:
- `src/types.ts` — added `RobotsPolicyResult`, extended `CrawlOptions` with `userAgent` and `ignoreRobots`.
- `src/storage.ts` — added `robots_policies` table, `getRobotsPolicy`, `saveRobotsPolicy`, `recordRobotsSkip`.
- `src/fetcher.ts` — `userAgent` parameter replaces hardcoded value.
- `src/runner.ts` — robots check between policy and fetch.
- `src/cli.ts` — `--user-agent` and `--ignore-robots` options.
