import { describe, expect, it, vi } from "vitest";
import { auditDigest } from "../server/services/intercompany/cutoverAuditJson";
import {
  previewQuickPropertiesCutover,
  quickCutoverPreviewDeps,
} from "../server/services/intercompany/historical-otw-conversion/historicalOtwConversionService";

type Input = Parameters<typeof previewQuickPropertiesCutover>[0];
type Deps = typeof quickCutoverPreviewDeps;

function evidence(quantity: string) {
  return {
    phase2Review: { parentReview: [], creditReview: [] },
    documents: { supplierMasters: [] },
    controls: [{ companyId: 11, stock: [{ id: 1, stockItemId: 5, quantity }] }],
  };
}
const fixtures = (original: string, reordered = false) => {
  const e = evidence(original);
  const data = reordered ? { controls: e.controls, documents: e.documents, phase2Review: e.phase2Review } : e;
  return { digest: auditDigest(data), data };
};
const request = (digest: string, fullGroup = true) =>
  ({
    role: "Developer",
    userId: "9",
    propertiesCompanyId: 10,
    erpCompanyId: 11,
    asOf: "2026-12-08",
    reviewEvidence: "Synthetic original journals reviewed",
    otw: { baselineDigest: digest, containerIds: [42], mappings: [] as Input["otw"]["mappings"], fullGroup },
    parent: { baselineDigest: digest },
  }) as Input;

/** Injected collaborators: a synthetic baseline and plan builders, no database. */
function fakeDeps() {
  const capture = vi.fn();
  const freeze = vi.fn(() => ({ digest: "frozen" }));
  const transaction = vi.fn((run: (tx: unknown) => unknown, _config?: unknown) => run({}));
  const deps = {
    withPropertiesCutoverAuditScope: (_input: unknown, run: (ids: number[]) => unknown) => run([10, 11]),
    transaction,
    loadPropertiesCutoverBaselineTx: capture,
    previouslyTransferredSupplierIds: async () => [],
    previouslyConvertedContainerIds: async () => [],
    planners: {
      freezePropertiesPhase2ReviewFromBaseline: freeze,
      prepareSupplierTransferPlan: () => ({ digest: "supplier", data: { signedTransferTotal: "0.00" } }),
      prepareHistoricalOtwPlan: () => ({
        digest: "otw",
        data: {
          supplierPlanDigest: "supplier",
          groupHeldReasons: [],
          rows: [],
          retainedPartnerSuppliers: [],
          heldSupplierIds: [],
          supplierIdsToTransfer: [],
        },
      }),
      preparePropertiesParentCutoverPlan: () => ({
        digest: "parent",
        data: {
          outstandingOtwContainerIds: [42],
          heldReasons: [],
          pairRows: [],
          tradingSetup: {
            digest: "setup",
            data: { heldReasons: [], counts: { ledgers: 0, suppliers: 0, relationships: 0 } },
          },
        },
      }),
    },
  };
  return { capture, freeze, transaction, deps: deps as unknown as Deps };
}

describe("compact Properties verification conflict classification", () => {
  it("verifies twice with stable synthetic evidence and refuses genuine digest drift", async () => {
    const { capture, freeze, transaction, deps } = fakeDeps();
    const captured = fixtures("15.00");
    capture
      .mockResolvedValueOnce(fixtures("15.00", true))
      .mockResolvedValueOnce(fixtures("15.00"))
      .mockResolvedValueOnce(fixtures("16.00"));
    const input = request(captured.digest);
    const first = await previewQuickPropertiesCutover(input, deps);
    expect(await previewQuickPropertiesCutover(input, deps)).toEqual(first);
    expect(first.postingAuthorized).toBe(false);
    expect(first.productionActivationAuthorized).toBe(false);
    await expect(previewQuickPropertiesCutover(input, deps)).rejects.toMatchObject({
      status: 409,
      code: "PROPERTIES_CUTOVER_BASELINE_STALE",
    });
    expect(freeze).toHaveBeenCalledTimes(2);
    expect(transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: "repeatable read",
      accessMode: "read only",
    });
  });
  it("does not mislabel an incomplete group as stale evidence", async () => {
    const { capture, deps } = fakeDeps();
    const captured = fixtures("15.00");
    capture.mockResolvedValueOnce(captured);
    await expect(previewQuickPropertiesCutover(request(captured.digest, false), deps)).rejects.toMatchObject({
      status: 400,
      code: "PROPERTIES_CUTOVER_FULL_GROUP_REQUIRED",
    });
  });
  it("defaults to the real collaborators", () => {
    expect(quickCutoverPreviewDeps.planners.prepareHistoricalOtwPlan.name).toBe("prepareHistoricalOtwPlan");
    expect(quickCutoverPreviewDeps.loadPropertiesCutoverBaselineTx.name).toBe("loadPropertiesCutoverBaselineTx");
  });
});
