import type { AllowedCrawlJob, FetchFailure, FetchSuccess } from "./types.js";

export async function fetchJob(job: AllowedCrawlJob, timeoutMs: number, maxBytes: number, userAgent: string): Promise<FetchSuccess | FetchFailure> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const fetchedAt = new Date().toISOString();

  try {
    const response = await fetch(job.url, {
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "user-agent": userAgent
      }
    });

    const contentType = response.headers.get("content-type");

    if (!response.ok) {
      return {
        kind: "fetch-failure",
        requestedUrl: job.url,
        fetchedAt,
        reason: "http-error",
        status: response.status
      };
    }

    const body = await readResponseBody(response, maxBytes);
    if (body === null) {
      return {
        kind: "fetch-failure",
        requestedUrl: job.url,
        fetchedAt,
        reason: "response-too-large",
        status: response.status
      };
    }

    return {
      kind: "fetch-success",
      requestedUrl: job.url,
      finalUrl: response.url,
      fetchedAt,
      status: response.status,
      contentType,
      body
    };
  } catch (error) {
    return {
      kind: "fetch-failure",
      requestedUrl: job.url,
      fetchedAt,
      reason: classifyFetchError(error)
    };
  } finally {
    clearTimeout(timeout);
  }
}

function classifyFetchError(error: unknown): FetchFailure["reason"] {
  if (error instanceof DOMException && error.name === "AbortError") {
    return "timeout";
  }

  if (error instanceof TypeError && error.message.toLowerCase().includes("fetch failed")) {
    const cause = error.cause;
    if (isNodeError(cause) && (cause.code === "ENOTFOUND" || cause.code === "EAI_AGAIN")) {
      return "dns-error";
    }

    return "network-error";
  }

  return "network-error";
}

async function readResponseBody(response: Response, maxBytes: number): Promise<string | null> {
  const contentLength = response.headers.get("content-length");
  if (contentLength && Number.parseInt(contentLength, 10) > maxBytes) {
    return null;
  }

  const reader = response.body?.getReader();
  if (!reader) {
    return await response.text();
  }

  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }

    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }

  return Buffer.concat(chunks).toString("utf8");
}

function isNodeError(error: unknown): error is { code: string } {
  return typeof error === "object" && error !== null && "code" in error && typeof (error as { code: unknown }).code === "string";
}
