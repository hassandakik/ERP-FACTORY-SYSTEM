import type { prepareHistoricalCostAdjustment } from "./historicalPoCostAdjustment";
import { cents } from "../payment-core/tradeRevisionMath";

/** Require a single change to freight on the same creditor. The authoritative
 * comparison uses the normalized plan built from both locked PO rows. */
export function assertLockedFreightRevision(
  plan: { changed: readonly string[]; goodsDelta: string; totalDelta: string } | undefined,
  changedLines: boolean,
  changingPayer: boolean,
  postingDate: string,
  businessDate: string
) {
  if (
    postingDate !== businessDate ||
    changedLines ||
    changingPayer ||
    !plan ||
    plan.goodsDelta !== "0.00" ||
    plan.changed.length !== 1 ||
    plan.changed[0] !== "freight" ||
    !/^-?\d+\.\d{2}$/.test(plan.totalDelta) ||
    Number(plan.totalDelta) === 0
  ) {
    throw new Error("Only a freight amount change on the current open business day is allowed");
  }
}

/** A freight-only update must leave NULL and higher-precision charges intact.
 * The normalized cost plan is evidence for arithmetic, not a full row image. */
export function freightOnlyPatch(plan: { changed: readonly string[]; goodsDelta: string; after: { freight: string } }) {
  if (plan.goodsDelta !== "0.00" || plan.changed.length !== 1 || plan.changed[0] !== "freight") return undefined;
  return { freight: plan.after.freight, chargesEdited: true };
}

/** Initial outstanding carrier freight is not a creditor reallocation of an
 * existing liability. Accept only zero -> positive, a single external ledger
 * credit, zero goods/supplier delta, and all other fields unchanged. */
export function assertInitialFreightRevision(
  prepared:
    | {
        plan: {
          changed: readonly string[];
          goodsDelta: string;
          totalDelta: string;
          before: { freight: string };
          after: { freight: string };
          supplierDelta: string;
          freightDelta: string;
        };
        evidence: {
          version: number;
          payerBefore?: { payer: string; accountId: number | null };
          payerAfter?: { payer: string; accountId: number | null };
          confirmedUnpaidFreight?: boolean;
          freightLegs?: readonly { accountId: number; amount: string }[];
        };
        payerChanged: boolean;
      }
    | undefined
    | null,
  changedLines: boolean,
  postingDate: string,
  businessDate: string
) {
  assertLockedFreightRevision(prepared?.plan, changedLines, false, postingDate, businessDate);
  if (!prepared) throw new Error("Verified initial freight plan required");
  const { plan, evidence } = prepared;
  const leg = evidence.freightLegs?.[0];
  if (
    !prepared.payerChanged ||
    plan.before.freight !== "0.00" ||
    !/^\d+\.\d{2}$/.test(plan.after.freight) ||
    Number(plan.after.freight) <= 0 ||
    plan.totalDelta !== plan.after.freight ||
    plan.freightDelta !== plan.after.freight ||
    plan.supplierDelta !== "0.00" ||
    evidence.version !== 3 ||
    evidence.payerBefore?.payer !== "supplier" ||
    evidence.payerBefore.accountId !== null ||
    evidence.payerAfter?.payer !== "parent" ||
    !evidence.payerAfter.accountId ||
    evidence.confirmedUnpaidFreight !== true ||
    evidence.freightLegs?.length !== 1 ||
    leg?.accountId !== evidence.payerAfter.accountId ||
    leg.amount !== plan.after.freight
  )
    throw new Error("Initial freight requires zero existing freight and one verified carrier liability credit");
}

/** Only incremental cost due to the already verified parent carrier is
 * authorized. Existing freight, supplier, payer and unrelated fields remain intact. */
export function assertAdditionalCarrierFreightRevision(
  prepared: Awaited<ReturnType<typeof prepareHistoricalCostAdjustment>> | undefined | null,
  changedLines: boolean,
  postingDate: string,
  businessDate: string
) {
  assertLockedFreightRevision(prepared?.plan, changedLines, !!prepared?.payerChanged, postingDate, businessDate);
  if (!prepared) throw new Error("Verified additional carrier freight plan required");
  const { plan, evidence, freight } = prepared;
  const account = freight.successorAccountId;
  const amount = cents(plan.after.freight).minus(plan.before.freight);
  const validLeg =
    evidence.version === 3
      ? evidence.payerBefore.payer === "parent" &&
        evidence.payerAfter.payer === "parent" &&
        evidence.payerBefore.accountId === account &&
        evidence.payerAfter.accountId === account &&
        evidence.freightLegs.length === 1 &&
        evidence.freightLegs[0]?.accountId === account &&
        evidence.freightLegs[0].amount === plan.totalDelta
      : evidence.freightAccountId === account && !!evidence.freightHandoverEventId;
  if (
    !freight.freightEditable ||
    freight.payer !== "parent" ||
    !account ||
    !cents(plan.before.freight).gt(0) ||
    !amount.gt(0) ||
    amount.toFixed(2) !== plan.totalDelta ||
    plan.freightDelta !== plan.totalDelta ||
    plan.supplierDelta !== "0.00" ||
    !validLeg
  )
    throw new Error("Additional freight must credit only the existing verified carrier for a positive amount");
  return account;
}
