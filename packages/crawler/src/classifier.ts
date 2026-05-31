import type { FetchFailure, FetchSuccess, HtmlResponse, PageRecord, UnsupportedResponse } from "./types.js";

export function classifyResponse(response: FetchSuccess): HtmlResponse | UnsupportedResponse {
  if (response.contentType?.toLowerCase().includes("text/html")) {
    return {
      kind: "html-response",
      requestedUrl: response.requestedUrl,
      finalUrl: response.finalUrl,
      fetchedAt: response.fetchedAt,
      status: response.status,
      contentType: "text/html",
      body: response.body
    };
  }

  return {
    kind: "unsupported-response",
    requestedUrl: response.requestedUrl,
    finalUrl: response.finalUrl,
    fetchedAt: response.fetchedAt,
    status: response.status,
    contentType: response.contentType
  };
}

export function failedFetchToRecord(failure: FetchFailure): PageRecord {
  return {
    kind: "dead-page-record",
    url: failure.requestedUrl,
    fetchedAt: failure.fetchedAt,
    reason: failure.reason,
    ...(failure.status ? { status: failure.status } : {})
  };
}

export function unsupportedResponseToRecord(response: UnsupportedResponse): PageRecord {
  return {
    kind: "dead-page-record",
    url: response.requestedUrl,
    fetchedAt: response.fetchedAt,
    reason: "unsupported-content",
    status: response.status
  };
}
