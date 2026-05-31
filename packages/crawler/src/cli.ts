#!/usr/bin/env node
import { Command } from "commander";
import { formatInspectSummary } from "./inspect.js";
import { runCrawler } from "./runner.js";
import { loadSeedsFromFile } from "./seeds.js";
import { CrawlerStorage } from "./storage.js";

const program = new Command();

program
  .name("crawler")
  .description("Crawl HTTP pages into typed SQLite page records")
  .version("0.1.0");

program
  .command("crawl")
  .description("Crawl seed URLs")
  .option("--seed <url>", "seed URL. Repeat this option for multiple seeds.", collect, [])
  .option("--seeds <file>", "path to newline-delimited seed file")
  .option("--max-pages <count>", "maximum number of pages to save", parseNonNegativeInteger, 100)
  .option("--max-depth <depth>", "maximum link depth to follow", parseNonNegativeInteger, 2)
  .option("--max-pages-per-host <count>", "maximum number of pages to save per host", parsePositiveInteger)
  .option("--db <path>", "SQLite database path", ".data/crawler.sqlite")
  .option("--timeout-ms <ms>", "HTTP timeout in milliseconds", parsePositiveInteger, 10_000)
  .option("--delay-ms <ms>", "minimum per-host delay between fetches in milliseconds", parseNonNegativeInteger, 500)
  .option("--max-bytes <bytes>", "maximum response body size in bytes", parsePositiveInteger, 5_000_000)
  .option("--user-agent <agent>", "User-Agent header for requests", "GoogleButMineCrawler/0.1")
  .option("--ignore-robots", "ignore robots.txt rules (for local experiments)", false)
  .action(
    async (options: {
      seed: string[];
      seeds?: string;
      maxPages: number;
      maxDepth: number;
      maxPagesPerHost?: number;
      db: string;
      timeoutMs: number;
      delayMs: number;
      maxBytes: number;
      userAgent: string;
      ignoreRobots: boolean;
    }) => {
    let allSeeds: string[] = [...options.seed];

    if (options.seeds) {
      const { seeds: fileSeedInputs, skippedCount } = loadSeedsFromFile(options.seeds);
      allSeeds = [...allSeeds, ...fileSeedInputs.map(s => s.normalizedUrl)];
      if (skippedCount > 0) {
        console.warn(`Warning: ${skippedCount} invalid line(s) skipped from ${options.seeds}`);
      }
    }

    if (allSeeds.length === 0) {
      console.error("Error: at least one --seed or --seeds must be provided");
      process.exit(1);
    }

    const summary = await runCrawler({
      seeds: allSeeds,
      maxPages: options.maxPages,
      maxDepth: options.maxDepth,
      dbPath: options.db,
      timeoutMs: options.timeoutMs,
      delayMs: options.delayMs,
      maxBytes: options.maxBytes,
      userAgent: options.userAgent,
      ignoreRobots: options.ignoreRobots,
      ...(options.maxPagesPerHost === undefined ? {} : { maxPagesPerHost: options.maxPagesPerHost })
    });

    console.log(`Crawl complete: saved=${summary.saved} frontierRemaining=${summary.frontierRemaining}`);
  }
  );

program
  .command("inspect")
  .description("Inspect crawler SQLite records without running a crawl")
  .option("--db <path>", "SQLite database path", ".data/crawler.sqlite")
  .option("--examples <count>", "number of examples to show per category", parseNonNegativeInteger, 5)
  .option("--json", "print machine-readable JSON", false)
  .action((options: { db: string; examples: number; json: boolean }) => {
    const storage = new CrawlerStorage(options.db);
    try {
      const summary = storage.inspectSummary(options.examples);
      if (options.json) {
        console.log(JSON.stringify(summary, null, 2));
        return;
      }

      console.log(formatInspectSummary(summary));
    } finally {
      storage.close();
    }
  });

await program.parseAsync(process.argv);

function collect(value: string, previous: string[]): string[] {
  return [...previous, value];
}

function parsePositiveInteger(value: string): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`Expected a positive integer, got ${value}`);
  }

  return parsed;
}

function parseNonNegativeInteger(value: string): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new Error(`Expected a non-negative integer, got ${value}`);
  }

  return parsed;
}
