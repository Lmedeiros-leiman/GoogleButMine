import Database from "better-sqlite3";
import { dirname } from "node:path";
import { mkdirSync } from "node:fs";
import type {
  AttemptSummary,
  CrawlJob,
  CrawlSkipReasonCount,
  CrawlSkipSummary,
  CrawlerInspectSummary,
  HostInspectSummary,
  HostState,
  JobStatusCount,
  PageRecord,
  RecordExample,
  RecordKindCount
} from "./types.js";
import { hostForUrl, normalizeUrl } from "./url.js";

export type RobotsPolicyRow = {
  host: string;
  fetchedAt: string;
  status: number;
  body: string | null;
  parsedJson: string | null;
  expiresAt: string;
};

export class CrawlerStorage {
  private readonly db: Database.Database;
  private readonly dbPath: string;
  private readonly insertRecord: Database.Statement;
  private readonly insertJob: Database.Statement;
  private readonly nextJobStatement: Database.Statement;
  private readonly markJobVisitedStatement: Database.Statement;
  private readonly scheduleRetryStatement: Database.Statement;
  private readonly insertAttempt: Database.Statement;
  private readonly insertSkip: Database.Statement;
  private readonly getRobotsPolicyStatement: Database.Statement;
  private readonly upsertRobotsPolicyStatement: Database.Statement;
  private readonly nextEligibleJobStatement: Database.Statement;
  private readonly soonestHostEligibleStatement: Database.Statement;
  private readonly upsertHostStateStatement: Database.Statement;
  private readonly pendingHostsStatement: Database.Statement;
  private readonly savedCountForHostStatement: Database.Statement;
  private readonly saveRecordAndAttempt: (params: SaveRecordParams) => void;

  constructor(dbPath: string) {
    this.dbPath = dbPath;
    mkdirSync(dirname(dbPath), { recursive: true });
    this.db = new Database(dbPath);
    this.db.pragma("journal_mode = WAL");
    this.db.exec(`
      create table if not exists page_records (
        url text primary key,
        final_url text,
        normalized_url text,
        canonical_url text,
        host text,
        kind text not null,
        status integer,
        fetched_at text not null,
        record_json text not null
      );

      create index if not exists page_records_kind_idx on page_records(kind);
      create index if not exists page_records_fetched_at_idx on page_records(fetched_at);

      create table if not exists crawl_jobs (
        url text primary key,
        depth integer not null,
        seed_host text not null,
        discovered_from text,
        status text not null,
        attempt_count integer not null default 0,
        next_attempt_after integer,
        last_error text,
        created_at text not null,
        updated_at text not null
      );

      create index if not exists crawl_jobs_status_idx on crawl_jobs(status, created_at);
      create index if not exists crawl_jobs_pending_host_idx on crawl_jobs(status, seed_host, depth, created_at);

      create table if not exists crawl_attempts (
        id integer primary key autoincrement,
        url text not null,
        host text,
        record_kind text not null,
        status integer,
        attempted_at text not null
      );

      create index if not exists crawl_attempts_url_idx on crawl_attempts(url);

      create table if not exists robots_policies (
        host text primary key,
        fetched_at text not null,
        status integer not null,
        body text,
        parsed_json text,
        expires_at text not null
      );

      create table if not exists host_states (
        host text primary key,
        next_fetch_after integer not null,
        updated_at text not null
      );
      create index if not exists host_states_next_fetch_after_idx on host_states(next_fetch_after);

      create table if not exists crawl_skips (
        id integer primary key autoincrement,
        url text not null,
        reason text not null,
        source_url text,
        created_at text not null
      );

      create index if not exists crawl_skips_reason_idx on crawl_skips(reason);
      create index if not exists crawl_skips_created_at_idx on crawl_skips(created_at);
    `);
    this.migrateCrawlJobs();

    this.ensurePageRecordColumns();
    this.ensureCrawlAttemptColumns();
    this.backfillHosts();
    this.db.exec(`
      create index if not exists page_records_normalized_url_idx on page_records(normalized_url);
      create index if not exists page_records_canonical_url_idx on page_records(canonical_url);
      create index if not exists page_records_host_idx on page_records(host);
      create index if not exists crawl_attempts_host_attempted_at_idx on crawl_attempts(host, attempted_at);
      create index if not exists crawl_jobs_pending_host_idx on crawl_jobs(status, seed_host, depth, created_at);
      create index if not exists host_states_next_fetch_after_idx on host_states(next_fetch_after);
    `);

    this.insertRecord = this.db.prepare(`
      insert into page_records (url, final_url, normalized_url, canonical_url, host, kind, status, fetched_at, record_json)
      values (@url, @finalUrl, @normalizedUrl, @canonicalUrl, @host, @kind, @status, @fetchedAt, @recordJson)
      on conflict(url) do update set
        final_url = excluded.final_url,
        normalized_url = excluded.normalized_url,
        canonical_url = excluded.canonical_url,
        host = excluded.host,
        kind = excluded.kind,
        status = excluded.status,
        fetched_at = excluded.fetched_at,
        record_json = excluded.record_json
    `);

    this.insertJob = this.db.prepare(`
      insert into crawl_jobs (url, depth, seed_host, discovered_from, status, created_at, updated_at)
      values (@url, @depth, @seedHost, @discoveredFrom, 'pending', @now, @now)
      on conflict(url) do nothing
    `);

    this.nextJobStatement = this.db.prepare(`
      select url, depth, seed_host, discovered_from
      from crawl_jobs
      where status = 'pending'
      order by depth asc, created_at asc
      limit 1
    `);

    this.markJobVisitedStatement = this.db.prepare(`
      update crawl_jobs
      set status = 'visited', next_attempt_after = null, last_error = null, updated_at = @now
      where url = @url
    `);

    this.scheduleRetryStatement = this.db.prepare(`
      update crawl_jobs
      set attempt_count = @attemptCount,
        next_attempt_after = @nextAttemptAfter,
        last_error = @lastError,
        updated_at = @now
      where url = @url and status = 'pending'
    `);

    this.insertAttempt = this.db.prepare(`
      insert into crawl_attempts (url, host, record_kind, status, attempted_at)
      values (@url, @host, @recordKind, @status, @attemptedAt)
    `);

    this.insertSkip = this.db.prepare(`
      insert into crawl_skips (url, reason, source_url, created_at)
      values (@url, @reason, @sourceUrl, @createdAt)
    `);

    this.getRobotsPolicyStatement = this.db.prepare(`
      select host, fetched_at, status, body, parsed_json, expires_at
      from robots_policies
      where host = @host
    `);

    this.upsertRobotsPolicyStatement = this.db.prepare(`
      insert into robots_policies (host, fetched_at, status, body, parsed_json, expires_at)
      values (@host, @fetchedAt, @status, @body, @parsedJson, @expiresAt)
      on conflict(host) do update set
        fetched_at = excluded.fetched_at,
        status = excluded.status,
        body = excluded.body,
        parsed_json = excluded.parsed_json,
        expires_at = excluded.expires_at
    `);

    this.nextEligibleJobStatement = this.db.prepare(`
      select j.url, j.depth, j.seed_host, j.discovered_from, j.attempt_count
      from crawl_jobs j
      left join host_states h on h.host = j.seed_host
      where j.status = 'pending'
        and (h.next_fetch_after is null or h.next_fetch_after <= @nowMs)
        and (j.next_attempt_after is null or j.next_attempt_after <= @nowMs)
      order by j.depth asc, j.created_at asc
      limit 1
    `);

    this.soonestHostEligibleStatement = this.db.prepare(`
      select min(max(coalesce(h.next_fetch_after, 0), coalesce(j.next_attempt_after, 0))) as soonest
      from crawl_jobs j
      left join host_states h on h.host = j.seed_host
      where j.status = 'pending'
        and max(coalesce(h.next_fetch_after, 0), coalesce(j.next_attempt_after, 0)) > @nowMs
    `);

    this.upsertHostStateStatement = this.db.prepare(`
      insert into host_states (host, next_fetch_after, updated_at)
      values (@host, @nextFetchAfter, @updatedAt)
      on conflict(host) do update set
        next_fetch_after = excluded.next_fetch_after,
        updated_at = excluded.updated_at
    `);

    this.pendingHostsStatement = this.db.prepare("select distinct seed_host from crawl_jobs where status = 'pending' order by seed_host asc");
    this.savedCountForHostStatement = this.db.prepare("select count(*) as count from page_records where host = @host");
    this.saveRecordAndAttempt = this.db.transaction((params: SaveRecordParams) => {
      this.insertRecord.run(params);
      this.insertAttempt.run(params);
    });
  }

  save(record: PageRecord): void {
    this.saveRecordAndAttempt({
      url: record.url,
      finalUrl: "finalUrl" in record ? record.finalUrl : null,
      normalizedUrl: normalizeUrl(record.url),
      canonicalUrl: "canonicalUrl" in record && record.canonicalUrl ? normalizeUrl(record.canonicalUrl) : null,
      host: hostForUrl(record.url),
      kind: record.kind,
      status: "status" in record ? record.status ?? null : null,
      fetchedAt: record.fetchedAt,
      recordKind: record.kind,
      attemptedAt: record.fetchedAt,
      recordJson: JSON.stringify(record)
    });
  }

  enqueueJob(job: CrawlJob): boolean {
    const normalized = normalizeUrl(job.url);
    if (!normalized) {
      return false;
    }

    const result = this.insertJob.run({
      url: normalized,
      depth: job.depth,
      seedHost: job.seedHost,
      discoveredFrom: job.discoveredFrom ?? null,
      now: new Date().toISOString()
    });

    return result.changes > 0;
  }

  nextJob(): CrawlJob | undefined {
    const row = this.nextJobStatement.get() as
      | { url: string; depth: number; seed_host: string; discovered_from: string | null }
      | undefined;

    if (!row) {
      return undefined;
    }

    this.markJobVisitedStatement.run({
      url: row.url,
      now: new Date().toISOString()
    });

    return {
      kind: "crawl-job",
      url: row.url,
      depth: row.depth,
      seedHost: row.seed_host,
      ...(row.discovered_from ? { discoveredFrom: row.discovered_from } : {})
    };
  }

  pendingJobCount(): number {
    const row = this.db.prepare("select count(*) as count from crawl_jobs where status = 'pending'").get() as { count: number };
    return row.count;
  }

  pendingJobCountExcludingHosts(excludedHosts: Set<string>): number {
    if (excludedHosts.size === 0) {
      return this.pendingJobCount();
    }

    const { sql, params } = excludedHostsClause(excludedHosts, "seed_host");
    const row = this.db
      .prepare(`select count(*) as count from crawl_jobs where status = 'pending' and ${sql}`)
      .get(params) as { count: number };
    return row.count;
  }

  all(): PageRecord[] {
    const rows = this.db.prepare("select record_json from page_records order by fetched_at asc").all() as Array<{ record_json: string }>;
    return rows.map((row) => JSON.parse(row.record_json) as PageRecord);
  }

  inspectSummary(exampleLimit: number): CrawlerInspectSummary {
    return {
      dbPath: this.dbPath,
      records: {
        total: this.countRows("page_records"),
        byKind: this.recordCountsByKind()
      },
      frontier: {
        byStatus: this.jobCountsByStatus()
      },
      attempts: {
        total: this.countRows("crawl_attempts"),
        recent: this.recentAttempts(exampleLimit)
      },
      skips: {
        total: this.countRows("crawl_skips"),
        byReason: this.skipCountsByReason(),
        recent: this.recentSkips(exampleLimit)
      },
      examples: {
        byKind: this.recordExamplesByKind(exampleLimit)
      },
      hosts: this.hostInspectSummaries()
    };
  }

  getRobotsPolicy(host: string): RobotsPolicyRow | undefined {
    const row = this.getRobotsPolicyStatement.get({ host }) as
      | { host: string; fetched_at: string; status: number; body: string | null; parsed_json: string | null; expires_at: string }
      | undefined;

    if (!row) {
      return undefined;
    }

    return {
      host: row.host,
      fetchedAt: row.fetched_at,
      status: row.status,
      body: row.body,
      parsedJson: row.parsed_json,
      expiresAt: row.expires_at
    };
  }

  saveRobotsPolicy(host: string, status: number, body: string | null, parsedJson: string | null, expiresAt: string): void {
    this.upsertRobotsPolicyStatement.run({
      host,
      fetchedAt: new Date().toISOString(),
      status,
      body,
      parsedJson,
      expiresAt
    });
  }

  recordRobotsSkip(url: string, kind: "robots-disallowed" | "robots-unavailable", reason: string): void {
    this.insertAttempt.run({
      url,
      host: hostForUrl(url),
      recordKind: kind,
      status: null,
      attemptedAt: new Date().toISOString()
    });
  }

  recordCrawlSkip(url: string, reason: string, sourceUrl?: string): void {
    this.insertSkip.run({
      url,
      reason,
      sourceUrl: sourceUrl ?? null,
      createdAt: new Date().toISOString()
    });
  }

  nextEligibleJob(nowMs: number): CrawlJob | undefined {
    const row = this.nextEligibleJobStatement.get({ nowMs }) as
      | CrawlJobRow
      | undefined;

    if (!row) {
      return undefined;
    }

    return rowToCrawlJob(row);
  }

  nextEligibleJobExcludingHosts(nowMs: number, excludedHosts: Set<string>): CrawlJob | undefined {
    if (excludedHosts.size === 0) {
      return this.nextEligibleJob(nowMs);
    }

    const { sql, params } = excludedHostsClause(excludedHosts, "j.seed_host");
    const row = this.db
      .prepare(
        `
        select j.url, j.depth, j.seed_host, j.discovered_from, j.attempt_count
        from crawl_jobs j
        left join host_states h on h.host = j.seed_host
        where j.status = 'pending'
          and (h.next_fetch_after is null or h.next_fetch_after <= @nowMs)
          and (j.next_attempt_after is null or j.next_attempt_after <= @nowMs)
          and ${sql}
        order by j.depth asc, j.created_at asc
        limit 1
      `
      )
      .get({ ...params, nowMs }) as CrawlJobRow | undefined;
    if (!row) {
      return undefined;
    }

    return rowToCrawlJob(row);
  }

  markJobVisited(url: string): void {
    this.markJobVisitedStatement.run({
      url,
      now: new Date().toISOString()
    });
  }

  scheduleRetry(url: string, attemptCount: number, nextAttemptAfter: number, lastError: string): void {
    this.scheduleRetryStatement.run({
      url,
      attemptCount,
      nextAttemptAfter,
      lastError,
      now: new Date().toISOString()
    });
  }

  soonestHostEligibleAt(nowMs: number): number | null {
    const row = this.soonestHostEligibleStatement.get({ nowMs }) as
      | { soonest: number | null }
      | undefined;
    return row?.soonest ?? null;
  }

  soonestHostEligibleAtExcludingHosts(nowMs: number, excludedHosts: Set<string>): number | null {
    if (excludedHosts.size === 0) {
      return this.soonestHostEligibleAt(nowMs);
    }

    const { sql, params } = excludedHostsClause(excludedHosts, "j.seed_host");
    const row = this.db
      .prepare(
        `
        select min(max(coalesce(h.next_fetch_after, 0), coalesce(j.next_attempt_after, 0))) as eligible_at
        from crawl_jobs j
        left join host_states h on h.host = j.seed_host
        where j.status = 'pending'
          and max(coalesce(h.next_fetch_after, 0), coalesce(j.next_attempt_after, 0)) > @nowMs
          and ${sql}
      `
      )
      .get({ ...params, nowMs }) as { eligible_at: number | null } | undefined;
    return row?.eligible_at ?? null;
  }

  savedCountForHost(host: string): number {
    const row = this.savedCountForHostStatement.get({ host }) as { count: number };
    return row.count;
  }

  pendingHosts(): string[] {
    const rows = this.pendingHostsStatement.all() as Array<{ seed_host: string }>;
    return rows.map((row) => row.seed_host);
  }

  touchHostState(host: string, nextFetchAfter: number): void {
    this.upsertHostStateStatement.run({
      host,
      nextFetchAfter,
      updatedAt: new Date().toISOString()
    });
  }

  close(): void {
    this.db.close();
  }

  private countRows(tableName: "page_records" | "crawl_jobs" | "crawl_attempts" | "crawl_skips"): number {
    const row = this.db.prepare(`select count(*) as count from ${tableName}`).get() as { count: number };
    return row.count;
  }

  private recordCountsByKind(): RecordKindCount[] {
    return this.db
      .prepare("select kind, count(*) as count from page_records group by kind order by count desc, kind asc")
      .all() as RecordKindCount[];
  }

  private jobCountsByStatus(): JobStatusCount[] {
    return this.db
      .prepare("select status, count(*) as count from crawl_jobs group by status order by status asc")
      .all() as JobStatusCount[];
  }

  private recentAttempts(limit: number): AttemptSummary[] {
    const rows = this.db
      .prepare(
        `
        select url, record_kind, status, attempted_at
        from crawl_attempts
        order by attempted_at desc, id desc
        limit @limit
      `
      )
      .all({ limit }) as Array<{ url: string; record_kind: string; status: number | null; attempted_at: string }>;

    return rows.map((row) => ({
      url: row.url,
      recordKind: row.record_kind,
      status: row.status,
      attemptedAt: row.attempted_at
    }));
  }

  private skipCountsByReason(): CrawlSkipReasonCount[] {
    return this.db
      .prepare("select reason, count(*) as count from crawl_skips group by reason order by count desc, reason asc")
      .all() as CrawlSkipReasonCount[];
  }

  private recentSkips(limit: number): CrawlSkipSummary[] {
    const rows = this.db
      .prepare(
        `
        select url, reason, source_url, created_at
        from crawl_skips
        order by created_at desc, id desc
        limit @limit
      `
      )
      .all({ limit }) as Array<{ url: string; reason: string; source_url: string | null; created_at: string }>;

    return rows.map((row) => ({
      url: row.url,
      reason: row.reason,
      sourceUrl: row.source_url,
      createdAt: row.created_at
    }));
  }

  private recordExamplesByKind(limit: number): Record<string, RecordExample[]> {
    const examples: Record<string, RecordExample[]> = {};
    for (const { kind } of this.recordCountsByKind()) {
      const rows = this.db
        .prepare(
          `
          select record_json
          from page_records
          where kind = @kind
          order by fetched_at desc
          limit @limit
        `
        )
        .all({ kind, limit }) as Array<{ record_json: string }>;

      examples[kind] = rows.map((row) => exampleFromRecord(JSON.parse(row.record_json) as PageRecord));
    }

    return examples;
  }

  private hostInspectSummaries(): HostInspectSummary[] {
    const summaries = new Map<string, HostInspectSummary>();
    const summaryForHost = (host: string): HostInspectSummary => {
      const existing = summaries.get(host);
      if (existing) {
        return existing;
      }

      const summary: HostInspectSummary = {
        host,
        records: 0,
        pendingJobs: 0,
        visitedJobs: 0,
        attempts: 0,
        indexableRecords: 0,
        deadRecords: 0
      };
      summaries.set(host, summary);
      return summary;
    };

    const recordRows = this.db.prepare("select host, kind from page_records where host is not null").all() as Array<{ host: string; kind: PageRecord["kind"] }>;
    for (const row of recordRows) {
      const summary = summaryForHost(row.host);
      summary.records += 1;
      if (row.kind === "indexable-page-record") {
        summary.indexableRecords += 1;
      }
      if (row.kind === "dead-page-record") {
        summary.deadRecords += 1;
      }
    }

    const jobRows = this.db.prepare("select seed_host, status from crawl_jobs").all() as Array<{ seed_host: string; status: "pending" | "visited" }>;
    for (const row of jobRows) {
      const summary = summaryForHost(row.seed_host);
      if (row.status === "pending") {
        summary.pendingJobs += 1;
      }
      if (row.status === "visited") {
        summary.visitedJobs += 1;
      }
    }

    const attemptRows = this.db.prepare("select host from crawl_attempts where host is not null").all() as Array<{ host: string }>;
    for (const row of attemptRows) {
      summaryForHost(row.host).attempts += 1;
    }

    return [...summaries.values()].sort((left, right) => {
      if (right.records !== left.records) {
        return right.records - left.records;
      }
      if (right.pendingJobs !== left.pendingJobs) {
        return right.pendingJobs - left.pendingJobs;
      }
      return left.host.localeCompare(right.host);
    });
  }

  private migrateCrawlJobs(): void {
    const columns = new Set(
      (this.db.prepare("pragma table_info(crawl_jobs)").all() as Array<{ name: string }>).map((column) => column.name)
    );

    if (!columns.has("attempt_count")) {
      this.db.exec("alter table crawl_jobs add column attempt_count integer not null default 0");
    }
    if (!columns.has("next_attempt_after")) {
      this.db.exec("alter table crawl_jobs add column next_attempt_after integer");
    }
    if (!columns.has("last_error")) {
      this.db.exec("alter table crawl_jobs add column last_error text");
    }

    this.db.exec("create index if not exists crawl_jobs_retry_idx on crawl_jobs(status, next_attempt_after)");
  }

  private ensurePageRecordColumns(): void {
    const columns = this.db.prepare("pragma table_info(page_records)").all() as Array<{ name: string }>;
    const columnNames = new Set(columns.map((column) => column.name));

    if (!columnNames.has("normalized_url")) {
      this.db.exec("alter table page_records add column normalized_url text");
    }
    if (!columnNames.has("canonical_url")) {
      this.db.exec("alter table page_records add column canonical_url text");
    }
    if (!columnNames.has("host")) {
      this.db.exec("alter table page_records add column host text");
    }
  }

  private ensureCrawlAttemptColumns(): void {
    const columns = this.db.prepare("pragma table_info(crawl_attempts)").all() as Array<{ name: string }>;
    const columnNames = new Set(columns.map((column) => column.name));

    if (!columnNames.has("host")) {
      this.db.exec("alter table crawl_attempts add column host text");
    }
  }

  private backfillHosts(): void {
    const updatePageRecordHost = this.db.prepare("update page_records set host = @host where url = @url");
    const pageRecordRows = this.db.prepare("select url from page_records where host is null").all() as Array<{ url: string }>;
    const backfillPageRecordHosts = this.db.transaction((rows: Array<{ url: string }>) => {
      for (const row of rows) {
        updatePageRecordHost.run({ url: row.url, host: hostForUrl(row.url) });
      }
    });
    backfillPageRecordHosts(pageRecordRows);

    const updateAttemptHost = this.db.prepare("update crawl_attempts set host = @host where id = @id");
    const attemptRows = this.db.prepare("select id, url from crawl_attempts where host is null").all() as Array<{ id: number; url: string }>;
    const backfillAttemptHosts = this.db.transaction((rows: Array<{ id: number; url: string }>) => {
      for (const row of rows) {
        updateAttemptHost.run({ id: row.id, host: hostForUrl(row.url) });
      }
    });
    backfillAttemptHosts(attemptRows);
  }
}

type SaveRecordParams = {
  url: string;
  finalUrl: string | null;
  normalizedUrl: string | null;
  canonicalUrl: string | null;
  host: string | null;
  kind: PageRecord["kind"];
  status: number | null;
  fetchedAt: string;
  recordJson: string;
  recordKind: PageRecord["kind"];
  attemptedAt: string;
};

type CrawlJobRow = {
  url: string;
  depth: number;
  seed_host: string;
  discovered_from: string | null;
  attempt_count?: number;
};

function rowToCrawlJob(row: CrawlJobRow): CrawlJob {
  return {
    kind: "crawl-job",
    url: row.url,
    depth: row.depth,
    seedHost: row.seed_host,
    ...(row.discovered_from ? { discoveredFrom: row.discovered_from } : {}),
    attemptCount: row.attempt_count ?? 0
  };
}

function exampleFromRecord(record: PageRecord): RecordExample {
  return {
    url: record.url,
    ...("title" in record ? { title: record.title } : {}),
    ...("reason" in record ? { reason: record.reason } : {})
  };
}

function excludedHostsClause(excludedHosts: Set<string>, columnName: string): { sql: string; params: Record<string, string> } {
  const params: Record<string, string> = {};
  const placeholders = [...excludedHosts].map((host, index) => {
    const key = `excludedHost${index}`;
    params[key] = host;
    return `@${key}`;
  });

  return {
    sql: `${columnName} not in (${placeholders.join(", ")})`,
    params
  };
}
