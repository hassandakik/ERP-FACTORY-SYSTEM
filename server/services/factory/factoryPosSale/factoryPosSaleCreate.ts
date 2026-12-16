// Factory POS sale create: read the request body and check everything that can
// refuse the sale before any write. Every refusal is thrown as a
// FactoryPosSaleRefusalError carrying the status and body the route answers with.
import type { Request } from "express";
import { eq, sql } from "drizzle-orm";
import { factoryPosSales } from "@shared/schema";
import { validateRefSacPosLines } from "@shared/factoryRefSacPos";
import { db } from "../../../db";
import type { FactoryAccessDecision } from "../../../lib/factoryAccessControl";
import type { ActiveCompanyPermissionContext } from "../../security/activeCompanyPermissionContext";
import { assertRefSacPosScope } from "../refSacPos";
import { FactoryPosSaleRefusalError } from "../../accounting/factoryPosReceipt";
import { factoryPosSaleRateOrThrow, refusedSaleBodyId, saleAmounts } from "./factoryPosSaleAmounts";

/** The validated request body of a factory POS sale (create or edit). */
export type FactoryPosSaleBody = Request["body"];

/** A 403 from the factory page guard keeps the guard's body shape. */
export class FactoryPosAccessDeniedError extends FactoryPosSaleRefusalError {
  override get body() {
    return { message: this.message, code: this.code };
  }
}

/** Throws a 400 refusal with this message. */
export function refuseSale(message: string): never {
  throw new FactoryPosSaleRefusalError(400, message);
}

/** The sale fields of a create request, once it names a company and at least one valid line. */
export function parseFactoryPosSaleCreate(
  companyId: number | undefined,
  userId: number | null,
  body: FactoryPosSaleBody
) {
  if (!companyId) refuseSale("No company selected");
  const { locationId, customerName, customerId, notes, txDate, currencyCode, cashAccountId } = body;
  const { paymentType, depositAmount, items, expenses } = body;
  if (!items || !Array.isArray(items) || items.length === 0) refuseSale("At least one item is required");
  for (const item of items) {
    if (!item.productId && !item.productName) refuseSale("Each item needs a product");
    if (!item.quantity || item.quantity <= 0) refuseSale("Quantity must be positive");
  }
  return {
    companyId,
    userId,
    locationId,
    customerName,
    customerId,
    notes,
    txDate,
    currencyCode,
    cashAccountId,
    paymentType,
    depositAmount,
    items,
    expenses,
  };
}

type ParsedPosSale = ReturnType<typeof parseFactoryPosSaleCreate>;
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

export interface FactoryPosSaleCreateRequest {
  /** The session's factory company (or current company). */
  companyId: number | undefined;
  userId: number | null;
  body: FactoryPosSaleBody;
  /** Whose locations the sale may name. */
  session: Pick<Request["session"], "factoryCompanyId" | "currentCompanyId">;
  /** The client's calendar date, for a sale without a date. */
  clientDate: string;
  /** REF SAC lines need the factory POS page and the active company's permission context. */
  refSac: {
    authorize: () => Promise<FactoryAccessDecision>;
    permissionContext: () => Promise<ActiveCompanyPermissionContext>;
  };
}

async function refSacSaleScope(
  request: FactoryPosSaleCreateRequest,
  refs: string[],
  sale: Pick<ParsedPosSale, "companyId" | "locationId">
): Promise<RefSacSaleScope> {
  if (refs.length) {
    const access = await request.refSac.authorize();
    if (!access.allowed) throw new FactoryPosAccessDeniedError(403, access.message, access.code);
  }
  const refContext = refs.length ? await request.refSac.permissionContext() : null;
  const refLocation = refContext
    ? assertRefSacPosScope(refContext, request.body.expectedCompanyId, sale.locationId)
    : null;
  if (refContext && refContext.companyId !== Number(sale.companyId)) {
    throw new FactoryPosSaleRefusalError(409, "Factory company changed.");
  }
  return { refContext, refLocation };
}

/** Parses and checks a POS sale create request; throws the refusal when it cannot be written. */
export async function prepareFactoryPosSale(request: FactoryPosSaleCreateRequest): Promise<PreparedPosSale> {
  const posSaleRequest = parseFactoryPosSaleCreate(request.companyId, request.userId, request.body);
  const { companyId, locationId, customerId, txDate, currencyCode, cashAccountId } = posSaleRequest;
  const { paymentType, depositAmount, items, expenses } = posSaleRequest;

  const refs = validateRefSacPosLines(items, currencyCode);
  const refScope = await refSacSaleScope(request, refs, posSaleRequest);
  const parsedCustomerId = customerId ? parseInt(customerId) : null;
  // Expense deductions (optional array of {accountId, description, amount})
  const amounts = saleAmounts({ paymentType, depositAmount, items, expenses });
  if (!amounts) refuseSale("Invalid amount");
  const refused = await refusedSaleBodyId(request.session, companyId, locationId, cashAccountId, amounts.expenseRows);
  if (refused) refuseSale(refused);
  const saleDate = txDate || request.clientDate;
  const rate = await factoryPosSaleRateOrThrow(companyId, {
    customerId: parsedCustomerId,
    cashAccountId,
    currencyCode,
    saleDate,
    posting: amounts.posting,
  });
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
