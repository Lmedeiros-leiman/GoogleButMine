# 009: Storage Scale Path

## Goal

Prepare the SQLite storage layer for larger crawls and define when to move to Postgres.

## Current State

SQLite stores records, jobs, and attempts. It is good for local controlled crawls but has limited concurrency and operational visibility.

## Proposed Behavior

Improve SQLite schema and access patterns first. Define measurable thresholds for when Postgres becomes necessary.

SQLite improvements:

- add host columns where repeated URL parsing makes queries slow;
- add indexes for pending job selection;
- keep writes in small transactions;
- add maintenance guidance for WAL and vacuum.

Postgres becomes a planned migration when crawl volume or concurrency exceeds local SQLite needs.

## Types / Interfaces

Introduce a storage port only when a second backend is actually being implemented:

```ts
interface CrawlerStore {
  enqueueJob(...): boolean;
  nextJob(): CrawlJob | undefined;
  save(record: PageRecord): void;
  inspectSummary(exampleLimit: number): CrawlerInspectSummary;
}
```

Do not abstract storage prematurely if SQLite remains the only backend.

## Storage Changes

Add migrations only when schema changes are needed by prior plans. Until then, keep schema creation in `CrawlerStorage`.

Future migration path:

- create a migrations folder;
- assign schema versions;
- test upgrade from existing DB files.

## CLI Changes

No immediate CLI change.

Future options may include:

```bash
--db sqlite:.data/crawler.sqlite
--db postgres://...
```

## Test Plan

- Storage tests for all existing SQLite behavior.
- Performance smoke test with thousands of queued jobs.
- Migration tests once schema versioning exists.
- Inspect remains compatible with older DBs where possible.

## Acceptance Criteria

- SQLite remains the default local backend.
- The repo documents clear thresholds for Postgres:
  - multiple crawler workers;
  - millions of jobs;
  - need for remote access;
  - need for stronger concurrent writes.
- Storage changes are driven by measured crawler needs, not speculative abstraction.

## Out Of Scope

- Implementing Postgres now.
- Distributed crawling.
- Queue systems such as Kafka, RabbitMQ, or Redis.
