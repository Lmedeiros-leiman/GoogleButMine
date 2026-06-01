# Crawler Context

## Purpose

The Crawler discovers and fetches web pages that may later be indexed.

## Domain Vocabulary

- URL frontier: the set of URLs waiting to be crawled.
- Fetch: an attempt to retrieve a URL over the network.
- Page record: the stored output of a successful fetch.
- Page state: the typed shape of a page after a specific crawler stage.
- Titleless page record: a fetched HTML page that is active but has no usable title.
- Titled page record: a fetched HTML page that is active and has a usable title.
- Dead page record: a URL that could not produce an active page because of an HTTP error, timeout, DNS failure, or unsupported response.

## Notes

Keep this context focused on discovery, fetching, crawl policy, and raw page storage.

Prefer representing crawler state with explicit types instead of nullable fields. If a missing or failed value changes downstream behavior, model it as a distinct page state.

SQLite is the default local crawler store. Long-running local crawls should keep WAL enabled, checkpoint periodically, and vacuum during maintenance windows after large deletes or churn.

Plan a Postgres migration when the crawler needs multiple workers, millions of queued jobs, remote database access, or stronger concurrent writes than local SQLite can provide.
