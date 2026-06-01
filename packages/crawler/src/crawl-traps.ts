export type CrawlTrapDecision =
  | { kind: "safe-url"; url: string }
  | { kind: "crawl-trap-url"; url: string; reason: CrawlTrapReason };

export type CrawlTrapReason =
  | "too-many-query-params"
  | "session-like-query-param"
  | "calendar-like-path"
  | "repeated-path-segment"
  | "search-url"
  | "too-deep-path";

export type CrawlTrapOptions = {
  maxUrlDepth?: number;
  maxQueryParams?: number;
};

export const DEFAULT_CRAWL_TRAP_OPTIONS = {
  maxUrlDepth: 12,
  maxQueryParams: 8
} satisfies Required<CrawlTrapOptions>;

const SESSION_QUERY_PARAMS = new Set(["session", "sid", "phpsessid"]);
const SEARCH_QUERY_PARAMS = new Set(["q", "query", "search"]);

export function detectCrawlTrap(input: string, options: CrawlTrapOptions = {}): CrawlTrapDecision {
  const maxUrlDepth = options.maxUrlDepth ?? DEFAULT_CRAWL_TRAP_OPTIONS.maxUrlDepth;
  const maxQueryParams = options.maxQueryParams ?? DEFAULT_CRAWL_TRAP_OPTIONS.maxQueryParams;

  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return { kind: "safe-url", url: input };
  }

  const normalizedInput = url.toString();
  const queryParamNames = [...url.searchParams.keys()];
  if (queryParamNames.length > maxQueryParams) {
    return { kind: "crawl-trap-url", url: normalizedInput, reason: "too-many-query-params" };
  }

  if (queryParamNames.some((name) => SESSION_QUERY_PARAMS.has(name.toLowerCase()))) {
    return { kind: "crawl-trap-url", url: normalizedInput, reason: "session-like-query-param" };
  }

  const pathSegments = url.pathname.split("/").filter(Boolean);
  if (isSearchUrl(pathSegments, url.searchParams)) {
    return { kind: "crawl-trap-url", url: normalizedInput, reason: "search-url" };
  }

  if (isCalendarLikePath(pathSegments)) {
    return { kind: "crawl-trap-url", url: normalizedInput, reason: "calendar-like-path" };
  }

  if (hasRepeatedPathSegment(pathSegments)) {
    return { kind: "crawl-trap-url", url: normalizedInput, reason: "repeated-path-segment" };
  }

  if (pathSegments.length > maxUrlDepth) {
    return { kind: "crawl-trap-url", url: normalizedInput, reason: "too-deep-path" };
  }

  return { kind: "safe-url", url: normalizedInput };
}

function isSearchUrl(pathSegments: string[], searchParams: URLSearchParams): boolean {
  const lastSegment = pathSegments.at(-1)?.toLowerCase();
  if (lastSegment !== "search") {
    return false;
  }

  return [...searchParams.keys()].some((name) => SEARCH_QUERY_PARAMS.has(name.toLowerCase()));
}

function isCalendarLikePath(pathSegments: string[]): boolean {
  return pathSegments.filter((segment) => isDateLikeSegment(segment)).length >= 3;
}

function isDateLikeSegment(segment: string): boolean {
  const decoded = decodeURIComponent(segment);
  if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(decoded)) {
    return true;
  }
  if (/^\d{4}$/.test(decoded)) {
    return true;
  }
  if (/^\d{1,2}$/.test(decoded)) {
    const numeric = Number(decoded);
    return numeric >= 1 && numeric <= 31;
  }

  return false;
}

function hasRepeatedPathSegment(pathSegments: string[]): boolean {
  const counts = new Map<string, number>();
  for (const segment of pathSegments) {
    const key = segment.toLowerCase();
    const count = (counts.get(key) ?? 0) + 1;
    if (count >= 3) {
      return true;
    }
    counts.set(key, count);
  }

  return false;
}
