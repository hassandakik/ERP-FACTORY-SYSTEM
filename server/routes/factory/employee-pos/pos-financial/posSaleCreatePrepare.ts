// Extracted from ./registerPosSaleCreateRoute.ts
import type { Request, Response } from "express";
import { eq, sql } from "drizzle-orm";
import { factoryPosSales } from "@shared/schema";
import { validateRefSacPosLines } from "@shared/factoryRefSacPos";
import { db } from "../../../../db";
import { getClientDate } from "../../../../lib/dateUtils";
import { authorizeFactoryPageAccess, sendFactoryAccessDenied } from "../../../../lib/factoryAccessControl";
import {
  getActiveCompanyPermissionContext,
  type ActiveCompanyPermissionContext,
} from "../../../../services/security/activeCompanyPermissionContext";
import { assertRefSacPosScope } from "../../../../services/factory/refSacPos";
import { refusedSaleBodyId, saleAmounts, saleRateOrRefuse } from "./sale-write-amounts";
import { parsePosSaleRequest } from "./parsePosSaleRequest";

type ParsedPosSale = Extract<ReturnType<typeof parsePosSaleRequest>, { done: false }>;
type PosSaleAmounts = NonNullable<ReturnType<typeof saleAmounts>>;
interface RefSacSaleScope {
  refContext: ActiveCompanyPermissionContext | null;
  refLocation: ReturnType<typeof assertRefSacPosScope> | null;
}

/** A create request that passed every pre-write refusal: parsed body, amounts, REF SAC scope and rate. */
export type PreparedPosSale = ParsedPosSale &
  PosSaleAmounts &
  RefSacSaleScope & {
    refs: string[];
    parsedCustomerId: number | null;
    saleDate: string;
    rate: string;
  };

async function refSacSaleScope(
  req: Request,
  res: Response,
  refs: string[],
  sale: Pick<ParsedPosSale, "companyId" | "locationId">
): Promise<RefSacSaleScope | null> {
  if (refs.length) {
    const access = await authorizeFactoryPageAccess(req, "factory/pos");
    if (!access.allowed) {
      sendFactoryAccessDenied(res, access);
      return null;
    }
  }
  const refContext = refs.length ? await getActiveCompanyPermissionContext(req) : null;
  const refLocation = refContext ? assertRefSacPosScope(refContext, req.body.expectedCompanyId, sale.locationId) : null;
  if (refContext && refContext.companyId !== Number(sale.companyId)) {
    res.status(409).json({ message: "Factory company changed." });
    return null;
  }
  return { refContext, refLocation };
}

/** Parses and checks a POS sale create request; sends the refusal and returns null when it cannot be written. */
export async function preparePosSaleCreate(req: Request, res: Response): Promise<PreparedPosSale | null> {
  const posSaleRequest = parsePosSaleRequest(req, res);
  if (posSaleRequest.done) return null;
  const { companyId, locationId, customerId, txDate, currencyCode, cashAccountId } = posSaleRequest;
  const { paymentType, depositAmount, items, expenses } = posSaleRequest;

  const refs = validateRefSacPosLines(items, currencyCode);
  const refScope = await refSacSaleScope(req, res, refs, posSaleRequest);
  if (!refScope) return null;
  const parsedCustomerId = customerId ? parseInt(customerId) : null;
  // Expense deductions (optional array of {accountId, description, amount})
  const amounts = saleAmounts({ paymentType, depositAmount, items, expenses });
  if (!amounts) {
    res.status(400).json({ message: "Invalid amount" });
    return null;
  }
  const refused = await refusedSaleBodyId(req.session, companyId, locationId, cashAccountId, amounts.expenseRows);
  if (refused) {
    res.status(400).json({ message: refused });
    return null;
  }
  const saleDate = txDate || getClientDate(req);
  const rate = await saleRateOrRefuse(res, companyId, {
    customerId: parsedCustomerId,
    cashAccountId,
    currencyCode,
    saleDate,
    posting: amounts.posting,
  });
  if (rate === null) return null;
  return { ...posSaleRequest, ...amounts, ...refScope, refs, parsedCustomerId, saleDate, rate };
}

/** Generate sale number */
export async function nextFactoryPosSaleNumber(companyId: number) {
  const [seqRow] = await db
    .select({ count: sql<number>`count(*)` })
    .from(factoryPosSales)
    .where(eq(factoryPosSales.companyId, companyId));
  const nextNum = (Number(seqRow?.count || 0) + 1).toString().padStart(4, "0");
  return `FPOS-${nextNum}`;
}
