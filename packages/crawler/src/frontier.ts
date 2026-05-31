import type { CrawlJob } from "./types.js";
import { normalizeUrl } from "./url.js";

export class UrlFrontier {
  private readonly queue: CrawlJob[] = [];
  private readonly queued = new Set<string>();
  private readonly visited = new Set<string>();

  enqueue(job: CrawlJob): boolean {
    const normalized = normalizeUrl(job.url);
    if (!normalized || this.queued.has(normalized) || this.visited.has(normalized)) {
      return false;
    }

    this.queued.add(normalized);
    this.queue.push({ ...job, url: normalized });
    return true;
  }

  next(): CrawlJob | undefined {
    const job = this.queue.shift();
    if (!job) {
      return undefined;
    }

    this.queued.delete(job.url);
    this.visited.add(job.url);
    return job;
  }

  hasVisited(url: string): boolean {
    const normalized = normalizeUrl(url);
    return normalized ? this.visited.has(normalized) : false;
  }

  get size(): number {
    return this.queue.length;
  }
}
