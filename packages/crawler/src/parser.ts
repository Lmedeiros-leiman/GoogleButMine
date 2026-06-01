import * as cheerio from "cheerio";
import type { CanonicalUrlDecision, HtmlResponse, ParsedHtmlPage, RobotsDirective } from "./types.js";
import { normalizeUrl, resolveLink } from "./url.js";

export type ParsedHtml = {
  title: string | null;
  links: string[];
  visibleText: string;
  textLength: number;
  headings: string[];
  canonicalUrl: string | null;
  robotsDirectives: RobotsDirective[];
  formSignals: string[];
};

export function parseHtml(response: HtmlResponse): ParsedHtml {
  const $ = cheerio.load(response.body);
  const title = normalizeTitle($("title").first().text());
  const links = new Set<string>();
  const headings = new Set<string>();
  const canonicalHref = $("link[rel~='canonical']").first().attr("href") ?? null;
  const canonicalUrl = canonicalHref ? resolveLink(canonicalHref, response.finalUrl) : null;
  const robotsDirectives = parseRobotsDirectives($("meta[name='robots' i]").attr("content") ?? "");
  const formSignals = collectFormSignals($);

  $("script, style, noscript, template, svg").remove();

  $("a[href]").each((_, element) => {
    const href = $(element).attr("href");
    if (!href) {
      return;
    }

    const resolved = resolveLink(href, response.finalUrl);
    if (resolved) {
      links.add(resolved);
    }
  });

  $("h1, h2, h3").each((_, element) => {
    const heading = normalizeText($(element).text());
    if (heading) {
      headings.add(heading);
    }
  });

  const visibleText = normalizeText($("body").text()) ?? "";

  return {
    title,
    links: [...links],
    visibleText,
    textLength: visibleText.length,
    headings: [...headings],
    canonicalUrl,
    robotsDirectives,
    formSignals
  };
}

export function htmlResponseToParsedPage(response: HtmlResponse): ParsedHtmlPage {
  const parsed = parseHtml(response);

  return {
    kind: "parsed-html-page",
    url: response.requestedUrl,
    finalUrl: response.finalUrl,
    fetchedAt: response.fetchedAt,
    status: response.status,
    contentType: "text/html",
    canonicalDecision: decideCanonicalUrl(response.requestedUrl, parsed.canonicalUrl),
    ...parsed
  };
}

export function decideCanonicalUrl(url: string, canonicalUrl: string | null): CanonicalUrlDecision {
  const normalizedUrl = normalizeUrl(url) ?? url;
  const normalizedCanonicalUrl = canonicalUrl ? normalizeUrl(canonicalUrl) : null;

  if (!normalizedCanonicalUrl || normalizedCanonicalUrl === normalizedUrl) {
    return {
      kind: "canonical-primary",
      url: normalizedUrl
    };
  }

  return {
    kind: "canonical-duplicate",
    url: normalizedUrl,
    canonicalUrl: normalizedCanonicalUrl
  };
}

function normalizeTitle(title: string): string | null {
  return normalizeText(title);
}

function normalizeText(text: string): string | null {
  const normalized = text.replace(/\s+/g, " ").trim();
  return normalized.length > 0 ? normalized : null;
}

function parseRobotsDirectives(content: string): RobotsDirective[] {
  const directives = new Set<RobotsDirective>();
  for (const part of content.split(",")) {
    const directive = part.trim().toLowerCase();
    if (directive === "noindex" || directive === "nofollow") {
      directives.add(directive);
    }
  }

  return [...directives];
}

function collectFormSignals($: cheerio.CheerioAPI): string[] {
  const signals = new Set<string>();
  if ($("input[type='password' i]").length > 0) {
    signals.add("password-input");
  }
  if ($("input[name*='email' i], input[name*='user' i], input[name*='login' i]").length > 0) {
    signals.add("identity-input");
  }
  if ($("form").length > 0) {
    signals.add("form");
  }

  return [...signals];
}
