# 008: URL Canonical Dedupe

## Goal

Reduce duplicate crawling and duplicate records caused by equivalent URLs.

## Current State

The crawler normalizes protocol, default ports, fragments, trailing slash in simple cases, and common tracking params. It extracts `canonicalUrl` but does not use it for dedupe.

## Proposed Behavior

Strengthen URL normalization before enqueueing and use HTML canonical links to record equivalence after fetch.

Normalization should:

- lowercase host;
- sort query parameters;
- remove known session params;
- remove empty query params;
- preserve meaningful paths and query params.

Canonical links should be stored and used to identify duplicate content without deleting the original fetched record.

## Types / Interfaces

Add:

```ts
type CanonicalUrlDecision =
  | { kind: "canonical-primary"; url: string }
  | { kind: "canonical-duplicate"; url: string; canonicalUrl: string };
```

Do not collapse records silently; represent duplicate state explicitly.

## Storage Changes

Add `canonical_url` column or query from `record_json` initially. Prefer adding indexed columns:

- `page_records.canonical_url`
- `page_records.normalized_url`

## CLI Changes

No required CLI change.

Optional later:

```bash
crawler inspect --duplicates
```

## Test Plan

- Unit tests for query sorting and session param removal.
- Unit tests ensuring meaningful query params are preserved.
- Parser/classifier test for canonical extraction remains green.
- Storage test showing duplicate canonical groups can be queried.

## Acceptance Criteria

- Equivalent URLs dedupe before enqueue when normalization can prove equivalence.
- Canonical links are stored in queryable form.
- Duplicate canonical state is visible to future indexer/ranker work.

## Out Of Scope

- Content hashing.
- Near-duplicate detection.
- Cross-domain canonical trust policy beyond storing the value.
