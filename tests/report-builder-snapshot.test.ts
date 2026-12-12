import { beforeEach, describe, expect, it, vi } from "vitest";
import { reportSnapshotRequestSchema } from "../shared/reportBuilder/snapshot";
import {
  createTenantDatabaseScope,
  runWithDatabaseScopeRuntimeContext,
} from "../server/services/security/databaseScopeRuntimeContext";

const { transaction, execute, executeReportSource, authorizeReportSource } = vi.hoisted(() => ({
  transaction: vi.fn(),
  execute: vi.fn(),
  executeReportSource: vi.fn(),
  authorizeReportSource: vi.fn(),
}));
vi.mock("../server/db", () => ({ db: { transaction } }));
vi.mock("../server/services/reportBuilder/source-engine/sourceEngine", () => ({
  assertIndependentReportTransaction: vi.fn(),
  authorizeReportSource,
  executeReportSource,
  listReportSourceDescriptors: () => [
    { id: "erp-containers", basis: "current-state" },
    { id: "posted-voucher-lines", basis: "recorded-transaction" },
  ],
}));

import { captureReportSnapshot } from "../server/services/reportBuilder/report-generation/reportSnapshot";
import { reportDateAt } from "../server/services/reportBuilder/automation-grant/snapshotProvenance";

const grant = { canRead: async () => true };
const inScope = <T>(work: () => T) =>
  runWithDatabaseScopeRuntimeContext(createTenantDatabaseScope(1, [2], "authorized-companies"), work);
const current = { source: "erp-containers", companyIds: [1] };
const dated = { source: "posted-voucher-lines", companyIds: [1], asOf: "2026-11-24" };
const input = {
  reportingDate: "2026-11-24",
  timezone: "Asia/Beirut",
  datasets: [
    { key: "containers", request: current },
    { key: "ledger", request: dated },
  ],
};

beforeEach(() => {
  transaction.mockReset().mockImplementation((work) => work({ execute }));
  execute.mockReset().mockResolvedValue({ rows: [{ captured_at: "2026-11-24T16:00:00.000Z" }] });
  authorizeReportSource.mockReset().mockResolvedValue(undefined);
  executeReportSource.mockReset().mockImplementation(async (_tx, request) => ({
    source: request.source,
    companyIds: request.companyIds,
    columns: [
      { key: "companyId", type: "integer", nullable: false },
      { key: "recordId", type: "integer", nullable: false },
    ],
    rows: [{ companyId: 1, recordId: 1 }],
    emptyCompanyIds: [],
    basis: request.asOf ? "recorded-transaction" : "current-state",
    from: request.from ?? null,
    asOf: request.asOf ?? null,
    consistency: "single-read-transaction",
  }));
});

describe("report-wide snapshot", () => {
  it("uses one read-only transaction and returns immutable provenance", async () => {
    const result = await inScope(() => captureReportSnapshot(input, grant));
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: "repeatable read",
      accessMode: "read only",
    });
    expect(executeReportSource).toHaveBeenCalledTimes(2);
    expect(executeReportSource.mock.calls[0][0]).toBe(executeReportSource.mock.calls[1][0]);
    expect(result.metadata).toMatchObject({
      rowCount: 2,
      uniqueReads: 2,
      reportingDate: input.reportingDate,
      consistency: "single-postgresql-repeatable-read",
      historicalKnowledgeReconstructed: false,
    });
    expect(result.metadata.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(Object.isFrozen(result.datasets[0].data.rows[0])).toBe(true);
  });
  it("deduplicates equivalent requests and counts each logical dataset against limits", async () => {
    const repeated = {
      ...input,
      datasets: [
        { key: "a", request: current },
        { key: "b", request: current },
      ],
    };
    const result = await inScope(() => captureReportSnapshot(repeated, grant));
    expect(result.metadata.uniqueReads).toBe(1);
    expect(result.metadata.rowCount).toBe(2);
    expect(result.metadata.datasets[0].dataSha256).toBe(result.metadata.datasets[1].dataSha256);
    expect(result.datasets[0].data).toBe(result.datasets[1].data);
    await expect(inScope(() => captureReportSnapshot({ ...repeated, maxRows: 1 }, grant))).rejects.toMatchObject({
      code: "SOURCE_LIMIT",
    });
  });
  it("authorizes all sources before opening the transaction", async () => {
    authorizeReportSource.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("Denied"));
    await expect(inScope(() => captureReportSnapshot(input, grant))).rejects.toThrow("Denied");
    expect(transaction).not.toHaveBeenCalled();
  });
  it("never returns a partial snapshot after a source failure", async () => {
    executeReportSource
      .mockResolvedValueOnce({
        source: "erp-containers",
        companyIds: [1],
        columns: [],
        rows: [],
        emptyCompanyIds: [1],
        basis: "current-state",
        from: null,
        asOf: null,
        consistency: "single-read-transaction",
      })
      .mockRejectedValueOnce(new Error("Unavailable"));
    await expect(inScope(() => captureReportSnapshot(input, grant))).rejects.toThrow("Unavailable");
  });
  it("rejects historical operational data and future dates", async () => {
    const historical = { ...input, reportingDate: "2026-11-23", datasets: [{ key: "a", request: current }] };
    await expect(inScope(() => captureReportSnapshot(historical, grant))).rejects.toMatchObject({
      code: "INVALID_REQUEST",
    });
    await expect(
      inScope(() => captureReportSnapshot({ ...input, reportingDate: "2026-11-25" }, grant))
    ).rejects.toMatchObject({ code: "INVALID_REQUEST" });
    expect(executeReportSource).not.toHaveBeenCalled();
  });
  it("blocks invalid dates, duplicate keys and invalid timezones", () => {
    expect(reportSnapshotRequestSchema.safeParse({ ...input, reportingDate: "2026-02-30" }).success).toBe(false);
    expect(reportSnapshotRequestSchema.safeParse({ ...input, timezone: "Invalid/Zone" }).success).toBe(false);
    expect(
      reportSnapshotRequestSchema.safeParse({ ...input, datasets: [input.datasets[0], input.datasets[0]] }).success
    ).toBe(false);
  });
  it("uses timezone-local dates across midnight", () => {
    expect(reportDateAt("2026-11-24T22:30:00Z", "Asia/Beirut")).toBe("2026-11-25");
    expect(reportDateAt("2026-11-24T22:30:00Z", "UTC")).toBe("2026-11-24");
  });
  it("enforces aggregate serialized byte limits", async () => {
    const result = await inScope(() => captureReportSnapshot(input, grant));
    const repeated = {
      ...input,
      datasets: Array.from({ length: 8 }, (_, i) => ({
        key: "binding" + i,
        request: current,
      })),
      maxBytes: 1024,
    };
    expect(result.metadata.bytes).toBeGreaterThan(0);
    await expect(inScope(() => captureReportSnapshot(repeated, grant))).rejects.toMatchObject({ code: "SOURCE_LIMIT" });
  });
  it("allows historical ledger periods without claiming historical knowledge reconstruction", async () => {
    const historical = {
      ...input,
      reportingDate: "2026-11-20",
      datasets: [{ key: "ledger", request: { ...dated, asOf: "2026-11-19", from: "2026-11-01" } }],
    };
    const result = await inScope(() => captureReportSnapshot(historical, grant));
    expect(result.metadata.historicalKnowledgeReconstructed).toBe(false);
    expect(result.metadata.datasets[0]).toMatchObject({ from: "2026-11-01", asOf: "2026-11-19" });
  });
  it("checks cancellation before database work", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      inScope(() => captureReportSnapshot(input, grant, { signal: controller.signal }))
    ).rejects.toMatchObject({ code: "CANCELLED" });
    expect(transaction).not.toHaveBeenCalled();
  });
});
