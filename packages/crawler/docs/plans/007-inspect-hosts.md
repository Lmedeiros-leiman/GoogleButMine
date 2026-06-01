# 007: Inspect Hosts

## Goal

Make crawler health observable by host, not only globally.

## Current State

`crawler inspect` reports global record counts, frontier status, attempts, and examples. It does not group by host.

## Proposed Behavior

Add host-focused inspection output showing which domains are consuming crawl budget, failing, waiting, or producing useful pages.

Human output should include a `Hosts` section. JSON output should expose the same data as typed fields.

## Types / Interfaces

Extend inspect summary:

```ts
type HostInspectSummary = {
  host: string;
  records: number;
  pendingJobs: number;
  visitedJobs: number;
  attempts: number;
  indexableRecords: number;
  deadRecords: number;
};
```

## Storage Changes

No required schema change if host is derived from URL. If queries become slow, add indexed host columns to `page_records`, `crawl_jobs`, and `crawl_attempts`.

## CLI Changes

Add:

```bash
crawler inspect --hosts
crawler inspect --hosts --json
```

Default inspect may show the top 10 hosts by records. `--hosts` shows the full host table.

## Test Plan

- Unit test host aggregation from mixed URLs.
- Storage test with multiple hosts and record kinds.
- CLI JSON test confirming host summaries are parseable.
- Human formatter test for the `Hosts` section.

## Acceptance Criteria

- Inspect shows host-level pending and visited counts.
- Inspect shows host-level useful vs dead counts.
- JSON output remains machine-readable without extra text.

## Out Of Scope

- Live progress display.
- TUI dashboard.
- Export to Prometheus or OpenTelemetry.
