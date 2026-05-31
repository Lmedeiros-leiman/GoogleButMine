# 003: Per-Host Politeness

## Goal

Throttle requests per host so crawling multiple domains does not accidentally overload any one site.

## Current State

The crawler has a global `--delay-ms` between fetches. It does not track last fetch time per host.

## Proposed Behavior

Replace global-only delay semantics with host-aware scheduling. The crawler may fetch from another host while one host is cooling down, but each host must respect its own delay.

For the current single-worker crawler, this means selecting the next pending job whose host is eligible. If no host is eligible, sleep until the soonest host becomes eligible.

## Types / Interfaces

Add host scheduling state:

```ts
type HostPolitenessState = {
  host: string;
  nextFetchAfter: string;
};
```

Keep delay as milliseconds in runtime options.

## Storage Changes

Add or derive host scheduling data:

- preferred: `host_states(host, next_fetch_after, updated_at)`
- alternative: derive from `crawl_attempts` per URL host for v1 simplicity

Use the explicit `host_states` table if implementing this feature.

## CLI Changes

Keep:

```bash
--delay-ms 500
```

Clarify help text to say it is a per-host delay.

## Test Plan

- Unit test host eligibility calculation.
- Integration test with two hosts showing one host cooldown does not block the other.
- Integration test with one host showing delay is respected between requests.

## Acceptance Criteria

- Two requests to the same host are separated by at least `delayMs`.
- A pending job for a different eligible host can run while another host waits.
- `crawler inspect` can later surface host cooldown state.

## Out Of Scope

- Parallel workers.
- Adaptive delay based on server response time.
- Global bandwidth limits.
