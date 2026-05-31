import Database from "better-sqlite3";
import { dirname } from "node:path";
import { mkdirSync } from "node:fs";
import type { AttemptSummary, CrawlJob, CrawlerInspectSummary, HostState, JobStatusCount, PageRecord, RecordExample, RecordKindCount } from "./types.js";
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
  private readonly insertAttempt: Database.Statement;
  private readonly getRobotsPolicyStatement: Database.Statement;
  private readonly upsertRobotsPolicyStatement: Database.Statement;
  private readonly nextEligibleJobStatement: Database.Statement;
  private readonly eligibleJobsStatement: Database.Statement;
  private readonly soonestHostEligibleStatement: Database.Statement;
  private readonly futureHostEligibilityStatement: Database.Statement;
  private readonly upsertHostStateStatement: Database.Statement;
  private readonly savedRecordUrlsStatement: Database.Statement;
  private readonly pendingHostsStatement: Database.Statement;
  private readonly pendingJobsStatement: Database.Statement;

  constructor(dbPath: string) {
    this.dbPath = dbPath;
    mkdirSync(dirname(dbPath), { recursive: true });
    this.db = new Database(dbPath);
    this.db.pragma("journal_mode = WAL");
    this.db.exec(`
      create table if not exists page_records (
        url text primary key,
        final_url text,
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
        created_at text not null,
        updated_at text not null
      );

      create index if not exists crawl_jobs_status_idx on crawl_jobs(status, created_at);

      create table if not exists crawl_attempts (
        id integer primary key autoincrement,
        url text not null,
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
    `);

    this.insertRecord = this.db.prepare(`
      insert into page_records (url, final_url, kind, status, fetched_at, record_json)
      values (@url, @finalUrl, @kind, @status, @fetchedAt, @recordJson)
      on conflict(url) do update set
        final_url = excluded.final_url,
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
      update crawl_jobs set status = 'visited', updated_at = @now where url = @url
    `);

    this.insertAttempt = this.db.prepare(`
      insert into crawl_attempts (url, record_kind, status, attempted_at)
      values (@url, @recordKind, @status, @attemptedAt)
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
      select j.url, j.depth, j.seed_host, j.discovered_from
      from crawl_jobs j
      left join host_states h on h.host = j.seed_host
      where j.status = 'pending'
        and (h.next_fetch_after is null or h.next_fetch_after <= @nowMs)
      order by j.depth asc, j.created_at asc
      limit 1
    `);

    this.eligibleJobsStatement = this.db.prepare(`
      select j.url, j.depth, j.seed_host, j.discovered_from
      from crawl_jobs j
      left join host_states h on h.host = j.seed_host
      where j.status = 'pending'
        and (h.next_fetch_after is null or h.next_fetch_after <= @nowMs)
      order by j.depth asc, j.created_at asc
    `);

    this.soonestHostEligibleStatement = this.db.prepare(`
      select min(h.next_fetch_after) as soonest
      from host_states h
      where exists (
        select 1 from crawl_jobs j
        where j.seed_host = h.host and j.status = 'pending'
      )
      and h.next_fetch_after > @nowMs
    `);

    this.futureHostEligibilityStatement = this.db.prepare(`
      select h.host, h.next_fetch_after
      from host_states h
      where exists (
        select 1 from crawl_jobs j
        where j.seed_host = h.host and j.status = 'pending'
      )
      and h.next_fetch_after > @nowMs
      order by h.next_fetch_after asc
    `);

    this.upsertHostStateStatement = this.db.prepare(`
      insert into host_states (host, next_fetch_after, updated_at)
      values (@host, @nextFetchAfter, @updatedAt)
      on conflict(host) do update set
        next_fetch_after = excluded.next_fetch_after,
        updated_at = excluded.updated_at
    `);

    this.savedRecordUrlsStatement = this.db.prepare("select url from page_records");
    this.pendingHostsStatement = this.db.prepare("select distinct seed_host from crawl_jobs where status = 'pending' order by seed_host asc");
    this.pendingJobsStatement = this.db.prepare("select seed_host from crawl_jobs where status = 'pending'");
  }

  save(record: PageRecord): void {
    this.insertRecord.run({
      url: record.url,
      finalUrl: "finalUrl" in record ? record.finalUrl : null,
      kind: record.kind,
      status: "status" in record ? record.status ?? null : null,
      fetchedAt: record.fetchedAt,
      recordJson: JSON.stringify(record)
    });
    this.insertAttempt.run({
      url: record.url,
      recordKind: record.kind,
      status: "status" in record ? record.status ?? null : null,
      attemptedAt: record.fetchedAt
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

    const rows = this.pendingJobsStatement.all() as Array<{ seed_host: string }>;
    return rows.filter((row) => !excludedHosts.has(row.seed_host)).length;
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
      examples: {
        byKind: this.recordExamplesByKind(exampleLimit)
      }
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
      recordKind: kind,
      status: null,
      attemptedAt: new Date().toISOString()
    });
  }

  nextEligibleJob(nowMs: number): CrawlJob | undefined {
    const row = this.nextEligibleJobStatement.get({ nowMs }) as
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

  nextEligibleJobExcludingHosts(nowMs: number, excludedHosts: Set<string>): CrawlJob | undefined {
    if (excludedHosts.size === 0) {
      return this.nextEligibleJob(nowMs);
    }

    const rows = this.eligibleJobsStatement.all({ nowMs }) as Array<{ url: string; depth: number; seed_host: string; discovered_from: string | null }>;
    const row = rows.find((candidate) => !excludedHosts.has(candidate.seed_host));
    if (!row) {
      return undefined;
    }

    this.markJobVisitedStatement.run({
      url: row.url,
      now: new Date().toISOString()
    });

    return rowToCrawlJob(row);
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

    const rows = this.futureHostEligibilityStatement.all({ nowMs }) as Array<{ host: string; next_fetch_after: number }>;
    const row = rows.find((candidate) => !excludedHosts.has(candidate.host));
    return row?.next_fetch_after ?? null;
  }

  savedCountForHost(host: string): number {
    const rows = this.savedRecordUrlsStatement.all() as Array<{ url: string }>;
    return rows.filter((row) => hostForUrl(row.url) === host).length;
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

  private countRows(tableName: "page_records" | "crawl_jobs" | "crawl_attempts"): number {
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
}

function rowToCrawlJob(row: { url: string; depth: number; seed_host: string; discovered_from: string | null }): CrawlJob {
  return {
    kind: "crawl-job",
    url: row.url,
    depth: row.depth,
    seedHost: row.seed_host,
    ...(row.discovered_from ? { discoveredFrom: row.discovered_from } : {})
  };
}

function exampleFromRecord(record: PageRecord): RecordExample {
  return {
    url: record.url,
    ...("title" in record ? { title: record.title } : {}),
    ...("reason" in record ? { reason: record.reason } : {})
  };
}
