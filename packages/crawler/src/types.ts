export type CrawlJob = {
  kind: "crawl-job";
  url: string;
  depth: number;
  seedHost: string;
  discoveredFrom?: string;
  attemptCount?: number;
};

export type NormalizedCrawlJob = {
  kind: "normalized-crawl-job";
  url: string;
  depth: number;
  seedHost: string;
  discoveredFrom?: string;
};

export type AllowedCrawlJob = {
  kind: "allowed-crawl-job";
  url: string;
  depth: number;
  seedHost: string;
  discoveredFrom?: string;
};

export type RejectedCrawlJob = {
  kind: "rejected-crawl-job";
  url: string;
  depth: number;
  seedHost: string;
  reason: "unsupported-protocol" | "cross-host";
  discoveredFrom?: string;
};

export type FetchSuccess = {
  kind: "fetch-success";
  requestedUrl: string;
  finalUrl: string;
  fetchedAt: string;
  status: number;
  contentType: string | null;
  body: string;
};

export type FetchFailure = {
  kind: "fetch-failure";
  requestedUrl: string;
  fetchedAt: string;
  reason: "http-error" | "timeout" | "dns-error" | "network-error" | "response-too-large";
  status?: number;
};

export type HtmlResponse = {
  kind: "html-response";
  requestedUrl: string;
  finalUrl: string;
  fetchedAt: string;
  status: number;
  contentType: "text/html";
  body: string;
};

export type UnsupportedResponse = {
  kind: "unsupported-response";
  requestedUrl: string;
  finalUrl: string;
  fetchedAt: string;
  status: number;
  contentType: string | null;
};

export type DeadPageRecord = {
  kind: "dead-page-record";
  url: string;
  fetchedAt: string;
  reason: "http-error" | "timeout" | "dns-error" | "unsupported-content" | "network-error" | "response-too-large";
  status?: number;
};

export type RobotsDirective = "noindex" | "nofollow";

export type CanonicalUrlDecision =
  | { kind: "canonical-primary"; url: string }
  | { kind: "canonical-duplicate"; url: string; canonicalUrl: string };

export type ParsedHtmlPage = {
  kind: "parsed-html-page";
  url: string;
  finalUrl: string;
  fetchedAt: string;
  status: number;
  contentType: "text/html";
  title: string | null;
  links: string[];
  visibleText: string;
  textLength: number;
  headings: string[];
  canonicalUrl: string | null;
  canonicalDecision: CanonicalUrlDecision;
  robotsDirectives: RobotsDirective[];
  formSignals: string[];
};

export type IndexablePageRecord = {
  kind: "indexable-page-record";
  url: string;
  finalUrl: string;
  fetchedAt: string;
  status: number;
  contentType: "text/html";
  title: string | null;
  links: string[];
  visibleText: string;
  textLength: number;
  headings: string[];
  canonicalUrl: string | null;
  canonicalDecision: CanonicalUrlDecision;
  robotsDirectives: RobotsDirective[];
  formSignals: string[];
};

export type LoginPageRecord = {
  kind: "login-page-record";
  url: string;
  finalUrl: string;
  fetchedAt: string;
  status: number;
  contentType: "text/html";
  title: string | null;
  links: string[];
  visibleText: string;
  textLength: number;
  headings: string[];
  canonicalUrl: string | null;
  canonicalDecision: CanonicalUrlDecision;
  robotsDirectives: RobotsDirective[];
  formSignals: string[];
  signals: string[];
};

export type LowContentPageRecord = {
  kind: "low-content-page-record";
  url: string;
  finalUrl: string;
  fetchedAt: string;
  status: number;
  contentType: "text/html";
  title: string | null;
  links: string[];
  visibleText: string;
  textLength: number;
  headings: string[];
  canonicalUrl: string | null;
  canonicalDecision: CanonicalUrlDecision;
  robotsDirectives: RobotsDirective[];
  formSignals: string[];
};

export type SoftErrorPageRecord = {
  kind: "soft-error-page-record";
  url: string;
  finalUrl: string;
  fetchedAt: string;
  status: number;
  contentType: "text/html";
  title: string | null;
  links: string[];
  visibleText: string;
  textLength: number;
  headings: string[];
  canonicalUrl: string | null;
  canonicalDecision: CanonicalUrlDecision;
  robotsDirectives: RobotsDirective[];
  formSignals: string[];
  signals: string[];
};

export type NoindexPageRecord = {
  kind: "noindex-page-record";
  url: string;
  finalUrl: string;
  fetchedAt: string;
  status: number;
  contentType: "text/html";
  title: string | null;
  links: string[];
  visibleText: string;
  textLength: number;
  headings: string[];
  canonicalUrl: string | null;
  canonicalDecision: CanonicalUrlDecision;
  robotsDirectives: RobotsDirective[];
  formSignals: string[];
};

export type QualityClassifiedPageRecord =
  | IndexablePageRecord
  | LoginPageRecord
  | LowContentPageRecord
  | SoftErrorPageRecord
  | NoindexPageRecord;

export type PageRecord = DeadPageRecord | QualityClassifiedPageRecord;

export type RobotsPolicyResult =
  | { kind: "robots-allowed"; url: string }
  | { kind: "robots-disallowed"; url: string; rule: string }
  | { kind: "robots-unavailable"; url: string; reason: string };

export type RetryDecision =
  | { kind: "retry-later"; url: string; nextAttemptAfter: string; attempt: number }
  | { kind: "give-up"; url: string; reason: DeadPageRecord["reason"] };

export type CrawlOptions = {
  seeds: string[];
  maxPages: number;
  maxDepth: number;
  maxPagesPerHost?: number;
  dbPath: string;
  timeoutMs: number;
  delayMs: number;
  maxBytes: number;
  userAgent: string;
  ignoreRobots: boolean;
  maxRetries?: number;
  retryBaseDelayMs?: number;
  maxUrlDepth?: number;
  maxQueryParams?: number;
};

export type RecordKindCount = {
  kind: PageRecord["kind"];
  count: number;
};

export type JobStatusCount = {
  status: "pending" | "visited";
  count: number;
};

export type AttemptSummary = {
  url: string;
  recordKind: string;
  status: number | null;
  attemptedAt: string;
};

export type CrawlSkipReasonCount = {
  reason: string;
  count: number;
};

export type CrawlSkipSummary = {
  url: string;
  reason: string;
  sourceUrl: string | null;
  createdAt: string;
};

export type RecordExample = {
  url: string;
  title?: string | null;
  reason?: string;
};

export type HostInspectSummary = {
  host: string;
  records: number;
  pendingJobs: number;
  visitedJobs: number;
  attempts: number;
  indexableRecords: number;
  deadRecords: number;
};

export type CrawlerInspectSummary = {
  dbPath: string;
  records: {
    total: number;
    byKind: RecordKindCount[];
  };
  frontier: {
    byStatus: JobStatusCount[];
  };
  attempts: {
    total: number;
    recent: AttemptSummary[];
  };
  skips: {
    total: number;
    byReason: CrawlSkipReasonCount[];
    recent: CrawlSkipSummary[];
  };
  examples: {
    byKind: Record<string, RecordExample[]>;
  };
  hosts: HostInspectSummary[];
};

export type HostState = {
  host: string;
  nextFetchAfter: number;
  updatedAt: string;
};
