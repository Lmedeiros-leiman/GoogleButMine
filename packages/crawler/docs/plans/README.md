# Crawler Open Web Roadmap

This roadmap describes how to evolve the crawler from controlled single-host crawls into a crawler that can safely process a large, curated list of domains.

Open web does not mean free expansion through every external link. For this project, it means crawling many approved seed domains with clear limits, politeness, observability, and recovery behavior.

## Current State

- Runtime: TypeScript and Node.
- Storage: SQLite at `.data/crawler.sqlite` by default.
- Frontier: persisted in `crawl_jobs`.
- Page records: typed records stored in `page_records`.
- Attempts: stored in `crawl_attempts`.
- Inspection: available through `crawler inspect`.
- Scope policy: current crawl expansion is single-host per seed.
- Page states: important outcomes are represented as explicit types.

## Ready For A Large Domain List

The crawler is ready for a large controlled domain list when it can:

- import and resume from seed files;
- respect `robots.txt`;
- enforce delay and page limits per host;
- retry temporary failures without hammering hosts;
- avoid common crawl traps;
- inspect crawl health by host;
- deduplicate URLs with stronger canonical rules;
- keep SQLite healthy until a clear Postgres threshold is reached.

## Implementation Order

1. [Seed File Import](./001-seed-file-import.md) ✓
2. [Robots.txt Policy](./002-robots-txt-policy.md) ✓
3. [Per-Host Politeness](./003-per-host-politeness.md)
4. [Max Pages Per Host](./004-max-pages-per-host.md)
5. [Retry And Backoff](./005-retry-backoff.md)
6. [Crawl Trap Detection](./006-crawl-trap-detection.md)
7. [Inspect Hosts](./007-inspect-hosts.md)
8. [URL Canonical Dedupe](./008-url-canonical-dedupe.md)
9. [Storage Scale Path](./009-storage-scale-path.md)

## Dependencies

- Seed file import should land before host-level policies are exercised at scale.
- Robots policy should land before broader domain lists are crawled.
- Per-host politeness and max pages per host should land before retry/backoff increases request volume.
- Crawl trap detection benefits from stronger URL canonicalization but can start with current normalization.
- Inspect hosts depends on host data being available in jobs, records, or derived from URLs.
- Storage scale work should come after the crawler has real crawl data to measure.
