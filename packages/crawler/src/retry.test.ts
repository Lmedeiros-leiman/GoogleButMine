import { describe, expect, it } from "vitest";
import { decideRetry, retryDelayMs } from "./retry.js";
import type { FetchFailure } from "./types.js";

describe("retry backoff", () => {
  it("calculates exponential retry delays", () => {
    expect(retryDelayMs(0, 1_000)).toBe(1_000);
    expect(retryDelayMs(1, 1_000)).toBe(2_000);
    expect(retryDelayMs(2, 1_000)).toBe(4_000);
  });

  it.each([
    makeFailure("timeout"),
    makeFailure("dns-error"),
    makeFailure("http-error", 429),
    makeFailure("http-error", 503)
  ])("schedules retryable failure %#", (failure) => {
    const decision = decideRetry(failure, {
      attemptCount: 0,
      maxRetries: 2,
      retryBaseDelayMs: 1_000,
      nowMs: Date.parse("2026-05-31T00:00:00.000Z")
    });

    expect(decision).toEqual({
      kind: "retry-later",
      url: "https://example.com",
      nextAttemptAfter: "2026-05-31T00:00:01.000Z",
      attempt: 1
    });
  });

  it.each([
    makeFailure("http-error", 404),
    makeFailure("network-error"),
    makeFailure("response-too-large")
  ])("gives up on non-retryable failure %#", (failure) => {
    const decision = decideRetry(failure, {
      attemptCount: 0,
      maxRetries: 2,
      retryBaseDelayMs: 1_000,
      nowMs: Date.parse("2026-05-31T00:00:00.000Z")
    });

    expect(decision).toEqual({
      kind: "give-up",
      url: "https://example.com",
      reason: failure.reason
    });
  });

  it("gives up when maxRetries is zero", () => {
    const decision = decideRetry(makeFailure("http-error", 503), {
      attemptCount: 0,
      maxRetries: 0,
      retryBaseDelayMs: 1_000,
      nowMs: Date.parse("2026-05-31T00:00:00.000Z")
    });

    expect(decision).toEqual({
      kind: "give-up",
      url: "https://example.com",
      reason: "http-error"
    });
  });

  it("gives up when the retry limit has already been reached", () => {
    const decision = decideRetry(makeFailure("timeout"), {
      attemptCount: 2,
      maxRetries: 2,
      retryBaseDelayMs: 1_000,
      nowMs: Date.parse("2026-05-31T00:00:00.000Z")
    });

    expect(decision.kind).toBe("give-up");
  });
});

function makeFailure(reason: FetchFailure["reason"], status?: number): FetchFailure {
  return {
    kind: "fetch-failure",
    requestedUrl: "https://example.com",
    fetchedAt: "2026-05-31T00:00:00.000Z",
    reason,
    ...(status === undefined ? {} : { status })
  };
}
