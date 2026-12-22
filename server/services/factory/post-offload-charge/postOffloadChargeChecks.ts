/** Checks made before a charge is added to an offloaded factory container. */
import { and, eq } from "drizzle-orm";
import { factoryContainers, factoryRawStock, ledgerAccounts } from "@shared/schema";
import { db } from "../../../db";
import { HttpError } from "../../../lib/httpError";
import { toMoney } from "../../../lib/money";
import { getOrCreateLedgerAccount } from "../../../routes/factory/helpers/_helpers";
import { resolveStoredFxRate, UnresolvedExchangeRateError } from "../currencyConversion";

export async function loadChargeContainer(companyId: number, containerId: number) {
  const [container] = await db
    .select()
    .from(factoryContainers)
    .where(and(eq(factoryContainers.id, containerId), eq(factoryContainers.companyId, companyId)));
  if (!container) throw new HttpError(404, "Container not found");
  if (container.status !== "OFFLOADED" && container.status !== "PARTIALLY_RECEIVED") {
    throw new HttpError(400, "Can only add post-offload charges to offloaded containers");
  }

  const containerCcy = container.currencyCode || "USD";
  const { fxRate: containerFxRate, looksSet: pocFxLooksSet } = resolveStoredFxRate(
    containerCcy,
    container.fxRateToUsdOffload || container.fxRateToUsd,
    container.fxRateConfirmed
  );
  if (!pocFxLooksSet) {
    throw new HttpError(400, new UnresolvedExchangeRateError(containerCcy).message);
  }
  if (toMoney(container.actualReceivedKg).lessThanOrEqualTo(0)) {
    throw new HttpError(400, "Container has no received weight");
  }

  // Guard: raw-stock row must exist
  const rawStockCheck = await db
    .select({ id: factoryRawStock.id })
    .from(factoryRawStock)
    .where(and(eq(factoryRawStock.companyId, companyId), eq(factoryRawStock.containerId, containerId)));
  if (rawStockCheck.length === 0) {
    throw new HttpError(
      400,
      "Cannot add post-offload charge because this offloaded container has no linked raw-stock record."
    );
  }

  return { container, containerCcy, containerFxRate };
}
export async function chargeAccounting(charge: { ledgerAccountId?: string; supplierId?: unknown }, companyId: number) {
  if (Number(Boolean(charge.ledgerAccountId)) + Number(Boolean(charge.supplierId)) !== 1) {
    throw new HttpError(
      400,
      "Each post-offload charge needs exactly one ledger account or supplier before it can be saved."
    );
  }
  if (charge.ledgerAccountId) {
    const lid = parseInt(charge.ledgerAccountId);
    const [acctRow] = await db
      .select({ companyId: ledgerAccounts.companyId })
      .from(ledgerAccounts)
      .where(eq(ledgerAccounts.id, lid));
    if (acctRow?.companyId !== companyId) {
      throw new HttpError(400, "Charge ledger account must belong to the selected company.");
    }
  }
  const cpAcctId = await getOrCreateLedgerAccount(companyId, "FACTORY_CHARGES_PAYABLE", "Factory Charges Payable");

  return { voucherCompanyId: companyId, chargesPayableAcctId: cpAcctId };
}
