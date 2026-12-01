import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchCompanyDiagnostic } from "./companyDiagnosticClient";

const request = {
  endpoint: "/api/admin/operational-monitoring?format=diagnostic",
  companyId: 7,
  signal: new AbortController().signal,
  responseField: "diagnosticReport",
  companyField: "eventScopeCompanyId" as const,
};

function mockResponse(body: unknown, ok = true) {
  const fetchMock = vi.fn(async () => ({ ok, status: ok ? 200 : 403, json: async () => body }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

describe("shared company diagnostic transport", () => {
  it("accepts only evidence from the selected company and uses an abortable no-store read", async () => {
    const report = { schemaVersion: 1, eventScopeCompanyId: 7, status: "ok" };
    const fetchMock = mockResponse({ diagnosticReport: report });
    expect(await fetchCompanyDiagnostic(request)).toEqual(report);
    expect(fetchMock).toHaveBeenCalledWith(request.endpoint, {
      credentials: "include",
      cache: "no-store",
      signal: request.signal,
    });
  });

  it("rejects old schemas, missing and foreign company IDs, and malformed responses", async () => {
    for (const report of [
      null,
      [],
      {},
      { schemaVersion: 2, eventScopeCompanyId: 7 },
      { schemaVersion: 1, eventScopeCompanyId: 8 },
    ]) {
      mockResponse({ diagnosticReport: report });
      await expect(fetchCompanyDiagnostic(request)).rejects.toThrow("DIAGNOSTIC_SCOPE_MISMATCH");
    }
  });

  it("does not parse a denied response", async () => {
    mockResponse({}, false);
    await expect(fetchCompanyDiagnostic(request)).rejects.toMatchObject({
      message: "DIAGNOSTIC_REQUEST_FAILED",
      status: 403,
    });
  });
});
