import { isPathAllowed, parseRobotsTxt, type ParsedRobotsRules } from "./robots-parser.js";
import type { CrawlerStorage } from "./storage.js";
import type { RobotsPolicyResult } from "./types.js";

type CachedPolicy = {
  rules: ParsedRobotsRules;
  status: "allowed" | "unavailable";
  expiresAt: number;
};

const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;
const UNAVAILABLE_TTL_MS = 30 * 60 * 1000;
const MAX_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export class RobotsCache {
  private readonly cache = new Map<string, CachedPolicy>();
  private readonly storage: CrawlerStorage;
  private readonly timeoutMs: number;
  private readonly userAgent: string;

  constructor(storage: CrawlerStorage, options: { timeoutMs: number; userAgent: string }) {
    this.storage = storage;
    this.timeoutMs = options.timeoutMs;
    this.userAgent = options.userAgent;
  }

  async checkUrl(url: string): Promise<RobotsPolicyResult> {
    const parsed = new URL(url);
    const host = parsed.host;
    const policy = await this.getPolicyForHost(host, parsed.protocol);

    if (policy.status === "unavailable") {
      return { kind: "robots-unavailable", url, reason: "robots.txt fetch failed" };
    }

    const result = isPathAllowed(policy.rules, parsed.pathname + parsed.search);
    if (!result.allowed) {
      return { kind: "robots-disallowed", url, rule: result.matchedRule ?? "" };
    }

    return { kind: "robots-allowed", url };
  }

  private async getPolicyForHost(host: string, protocol: string): Promise<CachedPolicy> {
    const cached = this.cache.get(host);
    if (cached && cached.expiresAt > Date.now()) {
      return cached;
    }

    const stored = this.storage.getRobotsPolicy(host);
    if (stored && new Date(stored.expiresAt).getTime() > Date.now()) {
      const policy: CachedPolicy = {
        rules: stored.parsedJson ? JSON.parse(stored.parsedJson) as ParsedRobotsRules : { allows: [], disallows: [] },
        status: stored.status >= 500 || stored.status === 0 ? "unavailable" : "allowed",
        expiresAt: new Date(stored.expiresAt).getTime()
      };
      this.cache.set(host, policy);
      return policy;
    }

    return await this.fetchAndCache(host, protocol);
  }

  private async fetchAndCache(host: string, protocol: string): Promise<CachedPolicy> {
    const robotsUrl = `${protocol}//${host}/robots.txt`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await fetch(robotsUrl, {
        redirect: "follow",
        signal: controller.signal,
        headers: { "user-agent": this.userAgent }
      });

      if (response.status === 404 || response.status === 410) {
        return this.cacheAllowAll(host, response.status);
      }

      if (!response.ok) {
        return this.cacheUnavailable(host, response.status);
      }

      const body = await response.text();
      const rules = parseRobotsTxt(body, this.userAgent);
      const ttlMs = this.parseTtl(response.headers.get("cache-control"));

      const expiresAt = Date.now() + ttlMs;
      this.storage.saveRobotsPolicy(
        host,
        response.status,
        body,
        JSON.stringify(rules),
        new Date(expiresAt).toISOString()
      );

      const policy: CachedPolicy = { rules, status: "allowed", expiresAt };
      this.cache.set(host, policy);
      return policy;
    } catch {
      return this.cacheUnavailable(host, 0);
    } finally {
      clearTimeout(timeout);
    }
  }

  private cacheAllowAll(host: string, status: number): CachedPolicy {
    const rules: ParsedRobotsRules = { allows: [], disallows: [] };
    const expiresAt = Date.now() + DEFAULT_TTL_MS;

    this.storage.saveRobotsPolicy(host, status, null, JSON.stringify(rules), new Date(expiresAt).toISOString());

    const policy: CachedPolicy = { rules, status: "allowed", expiresAt };
    this.cache.set(host, policy);
    return policy;
  }

  private cacheUnavailable(host: string, status: number): CachedPolicy {
    const rules: ParsedRobotsRules = { allows: [], disallows: [] };
    const expiresAt = Date.now() + UNAVAILABLE_TTL_MS;

    this.storage.saveRobotsPolicy(host, status, null, null, new Date(expiresAt).toISOString());

    const policy: CachedPolicy = { rules, status: "unavailable", expiresAt };
    this.cache.set(host, policy);
    return policy;
  }

  private parseTtl(cacheControl: string | null): number {
    if (!cacheControl) {
      return DEFAULT_TTL_MS;
    }

    const match = cacheControl.match(/max-age=(\d+)/);
    if (!match) {
      return DEFAULT_TTL_MS;
    }

    const seconds = Number.parseInt(match[1]!, 10);
    const ms = seconds * 1000;
    return Math.min(Math.max(ms, 0), MAX_TTL_MS);
  }
}
