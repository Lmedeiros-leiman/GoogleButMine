import type { ParsedHtmlPage, QualityClassifiedPageRecord } from "./types.js";

const LOW_CONTENT_THRESHOLD = 300;
const LOGIN_PATTERNS = [/login/i, /sign in/i, /entrar/i, /senha/i, /account/i];
const SOFT_ERROR_PATTERNS = [/404/i, /not found/i, /page not found/i, /access denied/i, /forbidden/i];

export function classifyPageQuality(page: ParsedHtmlPage): QualityClassifiedPageRecord {
  if (page.robotsDirectives.includes("noindex")) {
    return {
      ...basePage(page),
      kind: "noindex-page-record"
    };
  }

  const softErrorSignals = collectSignals(page, SOFT_ERROR_PATTERNS);
  if (softErrorSignals.length > 0) {
    return {
      ...basePage(page),
      kind: "soft-error-page-record",
      signals: softErrorSignals
    };
  }

  const loginSignals = collectLoginSignals(page);
  for (const signal of page.formSignals) {
    if (signal === "password-input" || signal === "identity-input") {
      loginSignals.push(signal);
    }
  }
  if (loginSignals.length > 0) {
    return {
      ...basePage(page),
      kind: "login-page-record",
      signals: loginSignals
    };
  }

  if (page.textLength < LOW_CONTENT_THRESHOLD) {
    return {
      ...basePage(page),
      kind: "low-content-page-record"
    };
  }

  return {
    ...basePage(page),
    kind: "indexable-page-record"
  };
}

function basePage(page: ParsedHtmlPage) {
  return {
    url: page.url,
    finalUrl: page.finalUrl,
    fetchedAt: page.fetchedAt,
    status: page.status,
    contentType: page.contentType,
    title: page.title,
    links: page.links,
    visibleText: page.visibleText,
    textLength: page.textLength,
    headings: page.headings,
    canonicalUrl: page.canonicalUrl,
    canonicalDecision: page.canonicalDecision,
    robotsDirectives: page.robotsDirectives,
    formSignals: page.formSignals
  };
}

function collectSignals(page: ParsedHtmlPage, patterns: RegExp[]): string[] {
  const haystack = `${page.title ?? ""} ${page.headings.join(" ")} ${page.visibleText}`;
  return patterns.filter((pattern) => pattern.test(haystack)).map((pattern) => pattern.source);
}

function collectLoginSignals(page: ParsedHtmlPage): string[] {
  const haystack = `${page.title ?? ""} ${page.headings.join(" ")}`;
  return LOGIN_PATTERNS.filter((pattern) => pattern.test(haystack)).map((pattern) => pattern.source);
}
