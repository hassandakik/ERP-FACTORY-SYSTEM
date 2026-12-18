import type { RemainingBinding } from "hmd-system-connector/remaining";
import { loadRetailSaleHistory } from "../retail/retail-sale/loadRetailSaleHistory";
import { authorizeRetailSaleRead } from "./retailSaleAuthorization";
import { stable } from "./posDraftValues";

type Actor = { employeeId: string };
type SaleRequest = { saleId: number; locationId: number };

async function output(context: unknown, actor: Actor, companyId: number, request: SaleRequest) {
  if (!(await authorizeRetailSaleRead(context, actor, companyId, request.locationId))) {
    throw new Error("HMD Retail sale access revoked");
  }
  const sale = await loadRetailSaleHistory(companyId, request.saleId);
  if (!sale || sale.locationId !== request.locationId) throw new Error("HMD Retail sale unavailable");
  const shiftId = requiredShiftId(sale);
  if (sale.currency !== "USD") throw new Error("HMD Retail sale currency is unsupported");
  if (sale.lines.length === 0 || sale.lines.length > 100)
    throw new Error("HMD Retail sale line history is empty or outside the bounded limit");
  const state = { ...sale, shiftId };
  return { ...state, revision: stable(state) };
}

export function createHmdRetailSaleBindings(input: { erpCommit: string }): readonly RemainingBinding<unknown>[] {
  if (!/^[a-f0-9]{40}$/.test(input.erpCommit)) throw new Error("Invalid HMD ERP revision");
  return [
    Object.freeze({
      key: "retail_sale" as const,
      reviewId: `erp-retail-sale-read-${input.erpCommit.slice(0, 12)}`,
      authorize: (context: unknown, actor: Actor, companyId: number, request: SaleRequest) =>
        authorizeRetailSaleRead(context, actor, companyId, request.locationId),
      read: output,
    }),
  ];
}

function requiredShiftId(sale: NonNullable<Awaited<ReturnType<typeof loadRetailSaleHistory>>>) {
  if (sale.status !== "completed") throw new Error("HMD Retail canceled sale history is not supported");
  const shiftId = sale.shiftId;
  if (typeof shiftId !== "number" || !Number.isSafeInteger(shiftId) || shiftId <= 0) {
    throw new Error("HMD Retail sale shift is unavailable");
  }
  return shiftId;
}
