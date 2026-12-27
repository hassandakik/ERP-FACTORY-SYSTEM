import {
  offloadContainer,
  linkedRawStock,
  chargeLedgerOwner,
} from "../../../services/factory/rawStockOffload/chargeLookups";
import { toMoney } from "../../../lib/money";
import { getClientDate } from "../../../lib/dateUtils";
import type { Request, Response } from "express";

import { resolveStoredFxRate, UnresolvedExchangeRateError } from "../../../services/factory/currencyConversion";
import { getOrCreateLedgerAccount } from "../../../services/factory/helpers/factoryRecordHelpers";

export async function loadChargeContainer(
  companyId: number,
  containerId: number,
  req: Request,
  reqTxDate: string | undefined,
  res: Response
) {
  const [container] = await offloadContainer(companyId, containerId);
  if (!container) return void res.status(404).json({ message: "Container not found" });
  if (container.status !== "OFFLOADED" && container.status !== "PARTIALLY_RECEIVED") {
    return void res.status(400).json({ message: "Can only add post-offload charges to offloaded containers" });
  }

  const txDate = reqTxDate || getClientDate(req);
  const containerCcy = container.currencyCode || "USD";
  const { fxRate: containerFxRate, looksSet: pocFxLooksSet } = resolveStoredFxRate(
    containerCcy,
    container.fxRateToUsdOffload || container.fxRateToUsd,
    container.fxRateConfirmed
  );
  if (!pocFxLooksSet) {
    return void res.status(400).json({ message: new UnresolvedExchangeRateError(containerCcy).message });
  }
  if (toMoney(container.actualReceivedKg).lessThanOrEqualTo(0)) {
    return void res.status(400).json({ message: "Container has no received weight" });
  }

  // Guard: raw-stock row must exist
  const rawStockCheck = await linkedRawStock(companyId, containerId);
  if (rawStockCheck.length === 0) {
    return void res.status(400).json({
      message: "Cannot add post-offload charge because this offloaded container has no linked raw-stock record.",
    });
  }

  return { container, txDate, containerCcy, containerFxRate };
}
export async function chargeAccounting(
  charge: { ledgerAccountId?: string; supplierId?: unknown },
  companyId: number,
  res: Response
) {
  if (Number(Boolean(charge.ledgerAccountId)) + Number(Boolean(charge.supplierId)) !== 1) {
    return void res.status(400).json({
      message: "Each post-offload charge needs exactly one ledger account or supplier before it can be saved.",
    });
  }
  if (charge.ledgerAccountId) {
    const lid = parseInt(charge.ledgerAccountId);
    const [acctRow] = await chargeLedgerOwner(lid);
    if (acctRow?.companyId !== companyId) {
      return void res.status(400).json({ message: "Charge ledger account must belong to the selected company." });
    }
  }
  const cpAcctId = await getOrCreateLedgerAccount(companyId, "FACTORY_CHARGES_PAYABLE", "Factory Charges Payable");

  return { voucherCompanyId: companyId, chargesPayableAcctId: cpAcctId };
}
