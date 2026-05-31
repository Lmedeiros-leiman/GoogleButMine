import type { CrawlerInspectSummary } from "./types.js";

export function formatInspectSummary(summary: CrawlerInspectSummary): string {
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
  lines.push("Attempts");
  lines.push(`  total: ${summary.attempts.total}`);
  for (const attempt of summary.attempts.recent) {
    const status = attempt.status === null ? "none" : attempt.status.toString();
    lines.push(`  ${attempt.attemptedAt} ${attempt.recordKind} ${status} ${attempt.url}`);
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
