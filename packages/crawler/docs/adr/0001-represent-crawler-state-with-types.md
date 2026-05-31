# ADR-0001: Represent Crawler State With Types

## Status

Accepted

## Context

The crawler behaves like a pipeline. A URL moves through stages such as normalization, policy checks, HTTP fetching, response classification, HTML extraction, and storage.

Some outcomes are meaningfully different even when they refer to the same original URL. For example, an active HTML page with a title, an active HTML page without a title, and a dead URL should not be represented as the same broad record with several nullable fields.

## Decision

Represent important crawler states as explicit types.

Examples:

```ts
type CrawlJob = {
  kind: "crawl-job";
  url: string;
  depth: number;
  discoveredFrom?: string;
};

type DeadPageRecord = {
  kind: "dead-page-record";
  url: string;
  fetchedAt: string;
  reason: "http-error" | "timeout" | "dns-error" | "unsupported-content" | "network-error";
  status?: number;
};

type TitlelessPageRecord = {
  kind: "titleless-page-record";
  url: string;
  finalUrl: string;
  fetchedAt: string;
  status: number;
  contentType: "text/html";
  links: string[];
};

type TitledPageRecord = {
  kind: "titled-page-record";
  url: string;
  finalUrl: string;
  fetchedAt: string;
  status: number;
  contentType: "text/html";
  title: string;
  links: string[];
};

type PageRecord = DeadPageRecord | TitlelessPageRecord | TitledPageRecord;
```

Use discriminated unions or equivalent language features so downstream code must handle every known state.

## Consequences

- Pipeline stages can advertise exactly which states they consume and produce.
- Missing data that matters to search quality becomes visible in the type system.
- Storage and indexing code must handle all page states explicitly.
- New crawler outcomes require adding a new state type or extending an existing union deliberately.
