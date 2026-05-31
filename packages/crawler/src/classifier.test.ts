import { describe, expect, it } from "vitest";
import { classifyResponse, failedFetchToRecord, unsupportedResponseToRecord } from "./classifier.js";

describe("classifyResponse", () => {
  it("classifies text/html responses as HTML", () => {
    const result = classifyResponse({
      kind: "fetch-success",
      requestedUrl: "https://example.com",
      finalUrl: "https://example.com",
      fetchedAt: "2026-05-31T00:00:00.000Z",
      status: 200,
      contentType: "text/html; charset=utf-8",
      body: "<html></html>"
    });

    expect(result.kind).toBe("html-response");
  });

  it("classifies non-HTML 2xx responses as unsupported", () => {
    const result = classifyResponse({
      kind: "fetch-success",
      requestedUrl: "https://example.com/file.pdf",
      finalUrl: "https://example.com/file.pdf",
      fetchedAt: "2026-05-31T00:00:00.000Z",
      status: 200,
      contentType: "application/pdf",
      body: "%PDF"
    });

    expect(result.kind).toBe("unsupported-response");
    if (result.kind !== "unsupported-response") {
      throw new Error("Expected unsupported response");
    }
    expect(unsupportedResponseToRecord(result).kind).toBe("dead-page-record");
  });
});

describe("failedFetchToRecord", () => {
  it("turns fetch failures into dead page records", () => {
    expect(
      failedFetchToRecord({
        kind: "fetch-failure",
        requestedUrl: "https://example.com/missing",
        fetchedAt: "2026-05-31T00:00:00.000Z",
        reason: "http-error",
        status: 404
      })
    ).toMatchObject({
      kind: "dead-page-record",
      reason: "http-error",
      status: 404
    });
  });
});
