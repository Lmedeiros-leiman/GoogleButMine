import type { DeadPageRecord, FetchFailure, RetryDecision } from "./types.js";

export function decideRetry(
  failure: FetchFailure,
  options: { attemptCount: number; maxRetries: number; retryBaseDelayMs: number; nowMs?: number }
): RetryDecision {
  if (!isRetryableFailure(failure) || options.attemptCount >= options.maxRetries) {
    return {
      kind: "give-up",
      url: failure.requestedUrl,
      reason: failure.reason as DeadPageRecord["reason"]
    };
  }

  const nextAttemptAfterMs = (options.nowMs ?? Date.now()) + retryDelayMs(options.attemptCount, options.retryBaseDelayMs);
  return {
    kind: "retry-later",
    url: failure.requestedUrl,
    nextAttemptAfter: new Date(nextAttemptAfterMs).toISOString(),
    attempt: options.attemptCount + 1
  };
}

export function retryDelayMs(attemptCount: number, retryBaseDelayMs: number): number {
  return retryBaseDelayMs * 2 ** attemptCount;
}

function isRetryableFailure(failure: FetchFailure): boolean {
  if (failure.reason === "timeout" || failure.reason === "dns-error") {
    return true;
  }

  return failure.reason === "http-error" && (failure.status === 429 || failure.status === 503);
}
