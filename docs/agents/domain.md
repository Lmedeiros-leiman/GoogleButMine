# Domain Docs

How the engineering skills should consume this repo's domain documentation when exploring the codebase.

## Before Exploring, Read These

- `CONTEXT-MAP.md` at the repo root. It points at one `CONTEXT.md` per app or package context.
- `docs/adr/` for system-wide architectural decisions.
- `<context>/docs/adr/` for context-specific decisions, when present.

If any of these files do not exist yet, proceed silently. The producer skill (`/grill-with-docs`) creates them lazily when terms or decisions actually get resolved.

## File Structure

This repo uses a multi-context monorepo layout:

```text
/
├── CONTEXT-MAP.md
├── docs/adr/
├── apps/
│   └── search/
│       ├── CONTEXT.md
│       └── docs/adr/
└── packages/
    ├── crawler/
    │   ├── CONTEXT.md
    │   └── docs/adr/
    ├── indexer/
    │   ├── CONTEXT.md
    │   └── docs/adr/
    ├── ranking/
    │   ├── CONTEXT.md
    │   └── docs/adr/
    └── shared/
        ├── CONTEXT.md
        └── docs/adr/
```

## Use The Glossary's Vocabulary

When your output names a domain concept, use the term as defined in the relevant `CONTEXT.md`. Do not drift to synonyms the glossary explicitly avoids.

If the concept you need is not in the glossary yet, either reconsider the term or note the gap for `/grill-with-docs`.

## Flag ADR Conflicts

If your output contradicts an existing ADR, surface it explicitly rather than silently overriding:

> Contradicts ADR-0007 (example decision) because...
