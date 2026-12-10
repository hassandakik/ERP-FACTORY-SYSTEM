import { describe, expect, it } from "vitest";
import { RequestRefusal } from "../server/lib/requestRefusal";
import {
  checkOffloadChargeCounterparties,
  planContainerOffload,
} from "../server/services/factory/rawStockOffload/offloadPlan";
import type { OffloadCharges } from "../server/services/factory/rawStockOffload/offloadTypes";

// Audit 4.2: the raw-stock offload is planned from explicit input (company, body,
// client date) with no req/res, and a refused request throws RequestRefusal
// carrying the status and body the route has always answered with.

async function refusalOf(promise: Promise<unknown>) {
  const error = await promise.then(
    () => null,
    (caught: unknown) => caught
  );
  expect(error).toBeInstanceOf(RequestRefusal);
  const refusal = error as RequestRefusal;
  return { status: refusal.status, body: refusal.body };
}

function refusalOfSync(run: () => void) {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(RequestRefusal);
    return { status: (error as RequestRefusal).status, body: (error as RequestRefusal).body };
  }
  return null;
}

const noCharges: OffloadCharges = {
  effectiveFreightSupplierId: null,
  freightVal: 0,
  otherChargesVal: 0,
  additionalChargesArr: [],
  dutyVal: 0,
  dutyStatus: "NONE",
};

describe("raw-stock offload plan", () => {
  it("refuses a request with no company, container or received weight", async () => {
    const clientDate = "2026-12-01";
    expect(await refusalOf(planContainerOffload({ companyId: null, body: {}, clientDate }))).toEqual({
      status: 400,
      body: { message: "No company selected" },
    });
    expect(await refusalOf(planContainerOffload({ companyId: 1, body: {}, clientDate }))).toEqual({
      status: 400,
      body: { message: "Container ID is required" },
    });
    expect(
      await refusalOf(planContainerOffload({ companyId: 1, body: { containerId: 1, receivedKg: "0" }, clientDate }))
    ).toEqual({ status: 400, body: { message: "receivedKg must be a positive finite number" } });
  });

  it("answers 404 for a container the company does not have", async () => {
    expect(
      await refusalOf(
        planContainerOffload({
          companyId: 1,
          body: { containerId: 2_000_000_000, receivedKg: "10" },
          clientDate: "2026-12-01",
        })
      )
    ).toEqual({ status: 404, body: { message: "Container not found" } });
  });

  it("refuses a positive first-receipt charge with no double-entry counterparty", () => {
    expect(refusalOfSync(() => checkOffloadChargeCounterparties({}, { ...noCharges, freightVal: 5 }))).toEqual({
      status: 400,
      body: { message: "Select the freight supplier or paying account before offloading." },
    });
    expect(refusalOfSync(() => checkOffloadChargeCounterparties({}, { ...noCharges, otherChargesVal: 5 }))).toEqual({
      status: 400,
      body: { message: "Select the other-charges supplier or paying account before offloading." },
    });
    expect(refusalOfSync(() => checkOffloadChargeCounterparties({}, { ...noCharges, dutyVal: 5 }))).toEqual({
      status: 400,
      body: { message: "Select the duty payment account before confirming duties and offloading." },
    });
    const twoPayees = { amount: "4", ledgerAccountId: "1", supplierId: "2" };
    expect(
      refusalOfSync(() => checkOffloadChargeCounterparties({}, { ...noCharges, additionalChargesArr: [twoPayees] }))
    ).toEqual({
      status: 400,
      body: { message: "Each positive additional charge needs exactly one paying account or supplier." },
    });
  });

  it("accepts charges that name their payee", () => {
    const charges: OffloadCharges = {
      ...noCharges,
      freightVal: 5,
      effectiveFreightSupplierId: 3,
      otherChargesVal: 2,
      dutyVal: 1,
      additionalChargesArr: [{ amount: "4", supplierId: "2" }],
    };
    expect(
      refusalOfSync(() => checkOffloadChargeCounterparties({ otherChargesAccountId: "9", dutyAccountId: "8" }, charges))
    ).toBeNull();
  });
});
