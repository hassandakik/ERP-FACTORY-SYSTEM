import { describe, expect, it, vi } from "vitest";
import type { DbTransaction } from "../server/db";
import type { AuditInput } from "../server/services/intercompany/capture-cutover-baseline/capturePropertiesCutoverBaseline";
import { auditDigest } from "../server/services/intercompany/cutoverAuditJson";
import {
  previewQuickPropertiesCutover,
  quickCutoverPreviewDeps,
} from "../server/services/intercompany/historical-otw-conversion/historicalOtwConversionService";
import { transactionOver } from "./helpers/fakeClientTransaction";

type Input = Parameters<typeof previewQuickPropertiesCutover>[0];
type Deps = typeof quickCutoverPreviewDeps;
type Planners = Deps["planners"];
type Plan<K extends keyof Planners> = ReturnType<Planners[K]>;
type Baseline = Awaited<ReturnType<Deps["loadPropertiesCutoverBaselineTx"]>>;
type Control = Baseline["data"]["controls"][number];
type ControlStock = Control["stock"][number];

/** The parts of a captured baseline the compact review reads. */
interface Evidence {
  phase2Review: Pick<Baseline["data"]["phase2Review"], "parentReview" | "creditReview">;
  documents: Pick<Baseline["data"]["documents"], "supplierMasters">;
  controls: Array<Pick<Control, "companyId"> & { stock: Array<Pick<ControlStock, "id" | "stockItemId" | "quantity">> }>;
}

function evidence(quantity: string): Evidence {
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
async function fakeDeps() {
  // A real transaction whose statements fail: the faked loaders run none.
  const tx = await transactionOver(() => {
    throw new Error("the compact review issued a statement");
  });
  const deps = {
    withPropertiesCutoverAuditScope: <T>(_input: AuditInput, run: (ids: number[]) => Promise<T>) => run([10, 11]),
    transaction: <T>(run: (tx: DbTransaction) => Promise<T>, _config?: Parameters<Deps["transaction"]>[1]) => run(tx),
    loadPropertiesCutoverBaselineTx: async (
      ..._args: Parameters<Deps["loadPropertiesCutoverBaselineTx"]>
    ): Promise<{ digest: string; data: Evidence }> => {
      throw new Error("no baseline queued");
    },
    previouslyTransferredSupplierIds: async (
      ..._args: Parameters<Deps["previouslyTransferredSupplierIds"]>
    ): Promise<number[]> => [],
    previouslyConvertedContainerIds: async (
      ..._args: Parameters<Deps["previouslyConvertedContainerIds"]>
    ): Promise<number[]> => [],
    planners: {
      freezePropertiesPhase2ReviewFromBaseline: (
        ..._args: Parameters<Planners["freezePropertiesPhase2ReviewFromBaseline"]>
      ): Pick<Plan<"freezePropertiesPhase2ReviewFromBaseline">, "digest"> => ({
        digest: "frozen",
      }),
      prepareSupplierTransferPlan: (
        ..._args: Parameters<Planners["prepareSupplierTransferPlan"]>
      ): {
        digest: string;
        data: Pick<Plan<"prepareSupplierTransferPlan">["data"], "signedTransferTotal">;
      } => ({ digest: "supplier", data: { signedTransferTotal: "0.00" } }),
      prepareHistoricalOtwPlan: (
        ..._args: Parameters<Planners["prepareHistoricalOtwPlan"]>
      ): {
        digest: string;
        data: Pick<
          Plan<"prepareHistoricalOtwPlan">["data"],
          | "supplierPlanDigest"
          | "groupHeldReasons"
          | "rows"
          | "retainedPartnerSuppliers"
          | "heldSupplierIds"
          | "supplierIdsToTransfer"
        >;
      } => ({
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
      preparePropertiesParentCutoverPlan: (
        ..._args: Parameters<Planners["preparePropertiesParentCutoverPlan"]>
      ): {
        digest: string;
        data: Pick<
          Plan<"preparePropertiesParentCutoverPlan">["data"],
          "outstandingOtwContainerIds" | "heldReasons" | "pairRows"
        > & {
          tradingSetup: {
            digest: string;
            data: Pick<
              Plan<"preparePropertiesParentCutoverPlan">["data"]["tradingSetup"]["data"],
              "heldReasons" | "counts"
            >;
          };
        };
      } => ({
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
  const capture = vi.spyOn(deps, "loadPropertiesCutoverBaselineTx");
  const freeze = vi.spyOn(deps.planners, "freezePropertiesPhase2ReviewFromBaseline");
  const transaction = vi.spyOn(deps, "transaction");
  // Every real collaborator returns at least what these fakes return.
  return { capture, freeze, transaction, deps: deps as Deps };
}

describe("compact Properties verification conflict classification", () => {
  it("verifies twice with stable synthetic evidence and refuses genuine digest drift", async () => {
    const { capture, freeze, transaction, deps } = await fakeDeps();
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
    const { capture, deps } = await fakeDeps();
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
