# 001: Seed File Import

## Goal

Allow the crawler to start from a newline-delimited file of domains or URLs, so large controlled crawls do not require many repeated `--seed` flags.

## Current State

The CLI accepts repeated `--seed <url>` values. Seeds are inserted into the SQLite-backed frontier in `crawl_jobs`. Each seed keeps a single-host scope through its `seedHost`.

## Proposed Behavior

Add support for `--seeds <file>`. The file contains one seed per line. Blank lines and lines starting with `#` are ignored.

Seed entries may be full URLs or bare domains. Bare domains are normalized to `https://<domain>/`.

The command should combine seeds from `--seed` and `--seeds`, deduplicate them through existing URL normalization, and enqueue them into the same `crawl_jobs` table.

## Types / Interfaces

Add a small seed-loading module:

```ts
type SeedInput = {
  raw: string;
  normalizedUrl: string;
};
```

Invalid lines should be skipped and reported in a summary, not represented as crawl jobs.

## Storage Changes

No schema change required. Seeds continue to become `crawl_jobs`.

## CLI Changes

Add:

```bash
crawler crawl --seeds seeds.txt
crawler crawl --seed https://example.com --seeds seeds.txt
```

The `--seed` option should no longer be required when `--seeds` is present.

## Test Plan

- Unit test parsing seed files with URLs, bare domains, comments, blanks, and invalid lines.
- CLI test that `--seeds` enqueues records through the existing crawl path.
- Integration test that repeated seeds are deduplicated.
- Typecheck remains green.

## Acceptance Criteria

- A file with `example.com` crawls `https://example.com/`.
- A file with comments and blank lines does not produce jobs for those lines.
- Re-running the same seed file with the same DB does not duplicate pending jobs.
- Existing repeated `--seed` behavior still works.

## Out Of Scope

- Remote seed files over HTTP.
- CSV or JSON seed formats.
- Separate `crawler seed import` command.
