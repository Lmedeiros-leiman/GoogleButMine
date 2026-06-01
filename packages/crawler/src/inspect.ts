import type { CrawlerInspectSummary } from "./types.js";

export type InspectFormatOptions = {
  showAllHosts?: boolean;
};

const DEFAULT_HOST_LIMIT = 10;

export function formatInspectSummary(summary: CrawlerInspectSummary, options: InspectFormatOptions = {}): string {
  const lines: string[] = [];

  lines.push(`Crawler DB: ${summary.dbPath}`);
  lines.push("");
  lines.push("Records");
  lines.push(`  total: ${summary.records.total}`);
  for (const row of summary.records.byKind) {
    lines.push(`  ${row.kind}: ${row.count}`);
  }

  lines.push("");
  lines.push("Frontier");
  if (summary.frontier.byStatus.length === 0) {
    lines.push("  no jobs");
  } else {
    for (const row of summary.frontier.byStatus) {
      lines.push(`  ${row.status}: ${row.count}`);
    }
  }

  lines.push("");
  lines.push("Hosts");
  const hosts = options.showAllHosts ? summary.hosts : summary.hosts.slice(0, DEFAULT_HOST_LIMIT);
  if (hosts.length === 0) {
    lines.push("  no hosts");
  } else {
    for (const host of hosts) {
      lines.push(
        `  ${host.host} records=${host.records} pending=${host.pendingJobs} visited=${host.visitedJobs} attempts=${host.attempts} indexable=${host.indexableRecords} dead=${host.deadRecords}`
      );
    }
  }

  lines.push("");
  lines.push("Attempts");
  lines.push(`  total: ${summary.attempts.total}`);
  for (const attempt of summary.attempts.recent) {
    const status = attempt.status === null ? "none" : attempt.status.toString();
    lines.push(`  ${attempt.attemptedAt} ${attempt.recordKind} ${status} ${attempt.url}`);
  }

  lines.push("");
  lines.push("Skips");
  lines.push(`  total: ${summary.skips.total}`);
  for (const row of summary.skips.byReason) {
    lines.push(`  ${row.reason}: ${row.count}`);
  }
  for (const skip of summary.skips.recent) {
    const source = skip.sourceUrl ? ` from=${skip.sourceUrl}` : "";
    lines.push(`  ${skip.createdAt} ${skip.reason} ${skip.url}${source}`);
  }

  lines.push("");
  lines.push("Examples");
  const entries = Object.entries(summary.examples.byKind);
  if (entries.length === 0) {
    lines.push("  no examples");
  } else {
    for (const [kind, examples] of entries) {
      lines.push(`  ${kind}`);
      for (const example of examples) {
        const details = [example.title ? `title="${example.title}"` : null, example.reason ? `reason=${example.reason}` : null]
          .filter(Boolean)
          .join(" ");
        lines.push(`    ${example.url}${details ? ` ${details}` : ""}`);
      }
    }
  }

  return lines.join("\n");
}
