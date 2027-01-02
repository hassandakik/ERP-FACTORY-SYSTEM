import { verifyReviewedRouteDelta } from "./hmd-connector-contract.mjs";

const ROUTE =
  /^(?:GET \/api\/factory\/stock-entry\/pending|POST \/api\/factory\/stock-entry\/pending|POST \/api\/reports\/item-market-analysis\/proformas\/sync)#1$/;

/** Pending production bales and a person's own saved proforma drafts are for people: never a connector tool. */
export function verifyPendingBalesDelta(review, earlier, read) {
  return verifyReviewedRouteDelta(review, earlier, read, { additions: 3, guardChanges: 0, pattern: ROUTE });
}
