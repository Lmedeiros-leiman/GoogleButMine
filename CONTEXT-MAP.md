# Context Map

This monorepo is organized around one user-facing search app and several internal search-engine capabilities.

## Contexts

| Context | Path | Purpose |
| ------- | ---- | ------- |
| Search App | `apps/search/CONTEXT.md` | User-facing web search experience and product workflows |
| Crawler | `packages/crawler/CONTEXT.md` | Fetching pages, respecting crawl rules, and producing raw page records |
| Indexer | `packages/indexer/CONTEXT.md` | Parsing fetched pages and building searchable indexes |
| Ranking | `packages/ranking/CONTEXT.md` | Scoring, ordering, and explaining search results |
| Shared | `packages/shared/CONTEXT.md` | Cross-context primitives, contracts, and utilities |

## System-Wide Decisions

Read `docs/adr/` for decisions that affect more than one context.

## Local Decisions

Read `<context>/docs/adr/` for decisions that apply only to one app or package.
