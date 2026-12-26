// Extracted from ./registerDaybookCostEditRoute.ts
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import type { Request, Response } from "express";
import { db } from "../../../db";
import { factoryDaybookEntries } from "@shared/schema";
import { and, eq } from "drizzle-orm";
import { parseMoneyInput } from "../../../lib/money";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

export async function parseDaybookCostEditRequest(req: Request, res: Response) {
  const session = req.session;
  const companyId = resolveActiveCompanyId(req);
  if (!companyId) return { done: true as const, value: sendNoCompanySelected(res) };
  const userId = session.userId ?? null;

  const currentRole = (session.currentRole || session.role || "").toLowerCase();
  if (!["admin", "owner", "developer"].includes(currentRole)) {
    return {
      done: true as const,
      value: res.status(403).json({ message: "Only Admin/Owner/Developer can edit container cost entries" }),
    };
  }

  const entryId = Number(req.params.entryId);
  if (isNaN(entryId) || entryId <= 0)
    return { done: true as const, value: res.status(400).json({ message: "Invalid entry ID" }) };

  const { newAmount, reason, newCurrencyCode, newFxRate } = req.body;
  if (!reason || typeof reason !== "string" || reason.trim().length === 0) {
    return { done: true as const, value: res.status(400).json({ message: "Edit reason is required" }) };
  }
  // Read the way parseFloat reads it, so the accepted input is unchanged.
  const parsedAmount = parseMoneyInput(newAmount);
  if (!parsedAmount || parsedAmount.lessThan(0)) {
    return { done: true as const, value: res.status(400).json({ message: "newAmount must be a non-negative number" }) };
  }
  // A supplied rate that does not parse used to make the entry's USD amount NaN.
  const requestFx = newFxRate ? parseMoneyInput(String(newFxRate)) : null;
  if (newFxRate && !requestFx)
    return { done: true as const, value: res.status(400).json({ message: "Invalid amount" }) };
  // The amount as the source columns receive it: the same text the float path wrote.
  const amountText = parsedAmount.toFixed();

  const COST_TX_TYPES = ["OFFLOAD_RAW_STOCK", "FREIGHT", "COMMISSION", "DUTY", "OTHER_CHARGE"];

  const [entry] = await db
    .select()
    .from(factoryDaybookEntries)
    .where(and(eq(factoryDaybookEntries.id, entryId), eq(factoryDaybookEntries.companyId, companyId)));
  if (!entry) return { done: true as const, value: res.status(404).json({ message: "Daybook entry not found" }) };
  if (!COST_TX_TYPES.includes(entry.txType)) {
    return {
      done: true as const,
      value: res
        .status(400)
        .json({ message: `txType '${entry.txType}' is not a cost entry — use the standard edit endpoint` }),
    };
  }
  return {
    done: false as const,
    companyId,
    userId,
    entryId,
    reason,
    newCurrencyCode,
    parsedAmount,
    requestFx,
    amountText,
    entry,
  };
}
