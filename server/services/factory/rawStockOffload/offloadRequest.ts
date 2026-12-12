import { and, eq } from "drizzle-orm";

import { factoryContainers, factorySuppliers } from "@shared/schema";

import { db } from "../../../db";
import { RequestRefusal } from "../../../lib/requestRefusal";
import { parseMoneyInput } from "../../../lib/money";
import { allLedgerAccountsOwned } from "../../../routes/helpers/companyOwnership";
import type { OffloadRequest, OffloadRequestBody } from "./offloadTypes";

/** A request amount as the number parseFloat read it (NaN when it does not parse). */
export function requestNumber(value: unknown): number {
  return parseMoneyInput(value)?.toNumber() ?? NaN;
}

/** Every body ledger-account id the path-based company scope never sees. */
function chargeAccountIds(body: OffloadRequestBody): unknown[] {
  return [
    body.freightAccountId,
    body.otherChargesAccountId,
    body.dutyAccountId,
    body.commission?.ledgerAccountId,
    ...(Array.isArray(body.additionalCharges) ? body.additionalCharges : []).map((charge) => charge?.ledgerAccountId),
  ];
}

/**
 * Check the offload request against the company and load its container.
 * Throws a RequestRefusal with the exact status and body the route always sent.
 */
export async function loadOffloadRequest(
  companyId: number | null | undefined,
  body: OffloadRequestBody
): Promise<OffloadRequest> {
  if (!companyId) throw new RequestRefusal(400, { message: "No company selected" });
  const { containerId, receivedKg } = body;
  if (!containerId) throw new RequestRefusal(400, { message: "Container ID is required" });
  if (!(await allLedgerAccountsOwned(companyId, chargeAccountIds(body)))) {
    throw new RequestRefusal(400, { message: "Account not found" });
  }

  // Validate receivedKg upfront — required for both first and subsequent receipts.
  // An explicit positive finite value is mandatory; the old `receivedKg || declaredKg`
  // fallback silently accepted a missing receivedKg and treated it as a full offload.
  const receivedKgInput = parseMoneyInput(receivedKg);
  if (!receivedKg || !receivedKgInput || receivedKgInput.lessThanOrEqualTo(0)) {
    throw new RequestRefusal(400, { message: "receivedKg must be a positive finite number" });
  }

  const [container] = await db
    .select()
    .from(factoryContainers)
    .where(and(eq(factoryContainers.id, containerId), eq(factoryContainers.companyId, companyId)));
  if (!container) throw new RequestRefusal(404, { message: "Container not found" });

  const [materialSupplier] = container.supplierId
    ? await db
        .select({ name: factorySuppliers.name })
        .from(factorySuppliers)
        .where(and(eq(factorySuppliers.id, container.supplierId), eq(factorySuppliers.companyId, companyId)))
    : [];
  return { companyId, containerId, receivedKg, body, container, materialSupplier };
}
