import { describe, expect, it, vi } from "vitest";
import { auditDigest } from "../server/services/intercompany/cutoverAuditJson";
import { previewQuickPropertiesCutover } from "../server/services/intercompany/historicalOtwConversionService";

const mocks = vi.hoisted(() => ({
  capture: vi.fn(),
  freeze: vi.fn(),
  transaction: vi.fn(),
}));
vi.mock("../server/db", () => ({ db: { transaction: mocks.transaction } }));
vi.mock("../server/services/intercompany/capturePropertiesCutoverBaseline", () => ({
  loadPropertiesCutoverBaselineTx: mocks.capture,
  freezePropertiesPhase2ReviewFromBaseline: mocks.freeze,
  withPropertiesCutoverAuditScope: (_input: unknown, run: (ids: number[]) => unknown) => run([10, 11]),
}));
vi.mock("../server/services/intercompany/containerTradingWorkbook", () => ({
  TradingImportError: class extends Error {
    constructor(
      public status: number,
      message: string,
      public code: string
    ) {
      super(message);
    }
  },
}));
vi.mock("../server/services/intercompany/preparePropertiesParentCutoverPlan", () => ({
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
}));
vi.mock("../server/services/intercompany/supplierTransferPlan", () => ({
  prepareSupplierTransferPlan: () => ({ digest: "supplier", data: { signedTransferTotal: "0.00" } }),
}));
vi.mock("../server/services/intercompany/prepareHistoricalOtwPlan", () => ({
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
}));
vi.mock("../server/services/intercompany/supplierHistoryEvidence", () => ({
  previouslyTransferredSupplierIds: async () => [],
}));
vi.mock("../server/services/intercompany/applyHistoricalOtwRehearsalTx", () => ({
  applyHistoricalOtwRehearsalTx: vi.fn(),
  previouslyConvertedContainerIds: async () => [],
}));
vi.mock("../server/services/intercompany/cutoverAuditCore", () => ({ exactAmount: vi.fn() }));

type Input = Parameters<typeof previewQuickPropertiesCutover>[0];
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
    userId: 9,
    propertiesCompanyId: 10,
    erpCompanyId: 11,
    asOf: "2026-12-08",
    reviewEvidence: "Synthetic original journals reviewed",
    otw: { baselineDigest: digest, containerIds: [42], mappings: [], fullGroup },
    parent: { baselineDigest: digest },
  }) as Input;

describe("compact Properties verification conflict classification", () => {
  it("verifies twice with stable synthetic evidence and refuses genuine digest drift", async () => {
    mocks.transaction.mockImplementation((run) => run({}));
    mocks.freeze.mockReturnValue({ digest: "frozen" });
    const captured = fixtures("15.00");
    mocks.capture
      .mockResolvedValueOnce(fixtures("15.00", true))
      .mockResolvedValueOnce(fixtures("15.00"))
      .mockResolvedValueOnce(fixtures("16.00"));
    const input = request(captured.digest);
    const first = await previewQuickPropertiesCutover(input);
    expect(await previewQuickPropertiesCutover(input)).toEqual(first);
    expect(first.postingAuthorized).toBe(false);
    expect(first.productionActivationAuthorized).toBe(false);
    await expect(previewQuickPropertiesCutover(input)).rejects.toMatchObject({
      status: 409,
      code: "PROPERTIES_CUTOVER_BASELINE_STALE",
    });
    expect(mocks.freeze).toHaveBeenCalledTimes(2);
    expect(mocks.transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: "repeatable read",
      accessMode: "read only",
    });
  });
  it("does not mislabel an incomplete group as stale evidence", async () => {
    const captured = fixtures("15.00");
    mocks.capture.mockResolvedValueOnce(captured);
    await expect(previewQuickPropertiesCutover(request(captured.digest, false))).rejects.toMatchObject({
      status: 400,
      code: "PROPERTIES_CUTOVER_FULL_GROUP_REQUIRED",
    });
  });
});
