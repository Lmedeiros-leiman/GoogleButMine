# 005: Retry And Backoff

## Goal

Retry temporary failures without repeatedly hammering hosts or permanently losing recoverable URLs.

## Current State

A fetch failure immediately becomes a `DeadPageRecord`. There is no retry count, retry schedule, or backoff.

## Proposed Behavior

For temporary failures, mark the job retryable and schedule it for later. Temporary failures include timeout, DNS temporary failure, HTTP `429`, and HTTP `503`.

After the retry limit is reached, save a `DeadPageRecord`.

## Types / Interfaces

Add retry outcome:

```ts
type RetryDecision =
  | { kind: "retry-later"; url: string; nextAttemptAfter: string; attempt: number }
  | { kind: "give-up"; url: string; reason: DeadPageRecord["reason"] };
```

Add crawl options:

```ts
maxRetries: number;
retryBaseDelayMs: number;
```

## Storage Changes

Extend `crawl_jobs`:

- `attempt_count`
- `next_attempt_after`
- `last_error`

Pending selection must only pick jobs where `next_attempt_after` is null or in the past.

## CLI Changes

Add:

```bash
--max-retries 2
--retry-base-delay-ms 30000
```

## Test Plan

- Unit test exponential backoff calculation.
- Integration test `503` schedules retry instead of immediately saving dead record.
- Integration test final retry saves `DeadPageRecord`.
- Integration test pending retry survives process restart.

## Acceptance Criteria

- Retryable failures are not immediately final unless retry limit is zero.
- Non-retryable failures still save `DeadPageRecord`.
- Backoff state persists in SQLite.

## Out Of Scope

- Infinite retries.
- Jitter beyond a small deterministic testable offset.
- Per-host circuit breakers.
