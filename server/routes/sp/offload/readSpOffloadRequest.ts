// Extracted from ./spOffloadRoutes.ts
import type { Request, Response } from "express";
import { db } from "../../../db";
import { eq, and, isNull } from "drizzle-orm";
import { locations } from "@shared/schema";
import { requireSpCompany, getSpAccount } from "../spHelpers";

export type SpOffloadChargeLine = {
  amountUsd?: unknown;
  chargeType: string;
  description?: string;
  prepaidChargeId?: string;
  parentAgentAccountId?: string;
  creditLedgerAccountId?: string;
  creditBankAccountId?: string;
};

export async function readSpOffloadRequest(req: Request, res: Response) {
  const companyId = await requireSpCompany(req, res);
  if (!companyId) return { done: true as const, value: undefined };

  const { containerId, offloadDate, chargeLines, locationId } = req.body;

  if (!containerId || !offloadDate) {
    return {
      done: true as const,
      value: res.status(400).json({ message: "containerId and offloadDate are required" }),
    };
  }

  if (!locationId) {
    return { done: true as const, value: res.status(400).json({ message: "locationId is required" }) };
  }
  const [offloadLocation] = await db
    .select()
    .from(locations)
    .where(
      and(eq(locations.id, parseInt(locationId)), eq(locations.companyId, companyId), isNull(locations.deletedAt))
    );
  if (!offloadLocation) {
    return { done: true as const, value: res.status(400).json({ message: "Invalid location for this company" }) };
  }

  const parsedContainerId = Number(containerId);
  if (!Number.isInteger(parsedContainerId) || parsedContainerId <= 0) {
    return { done: true as const, value: res.status(400).json({ message: "Invalid containerId" }) };
  }

  // Fetch SP accounts
  const otwAcct = await getSpAccount(companyId, "sp_goods_otw");
  const otwClrAcct = await getSpAccount(companyId, "sp_otw_clearing");
  const prepaidAcct = await getSpAccount(companyId, "sp_prepaid");
  const stockAcct = await getSpAccount(companyId, "sp_stock");
  const costClrAcct = await getSpAccount(companyId, "sp_cost_clearing");

  if (!otwAcct || !otwClrAcct || !stockAcct || !costClrAcct) {
    return {
      done: true as const,
      value: res.status(400).json({ message: "SP accounts not configured. Run setup first." }),
    };
  }

  // Charges the user adds in the offload dialog (prepaid, cash, payables, agents…).
  // The supplier-invoice charges stated on the container itself are added below,
  // once the container row is locked, so they cannot be forgotten or re-typed.
  const requestedCharges: SpOffloadChargeLine[] = Array.isArray(chargeLines) ? chargeLines : [];
  return {
    done: false as const,
    companyId,
    offloadDate,
    offloadLocation,
    parsedContainerId,
    otwAcct,
    otwClrAcct,
    prepaidAcct,
    stockAcct,
    costClrAcct,
    requestedCharges,
  };
}
