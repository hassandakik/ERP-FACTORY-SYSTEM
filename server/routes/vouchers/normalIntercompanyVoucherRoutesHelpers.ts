// Extracted from ./normalIntercompanyVoucherRoutes.ts
import type { Request } from "express";
import { and, eq, or, inArray, isNull } from "drizzle-orm";
import { bankAccounts, companies, intercompanyRelationshipPolicies, ledgerAccounts } from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import { db } from "../../db";
import { hasIntercompanyVoucherPoliciesTable } from "../../lib/intercompanyTradeAvailability";
import { type EditIdentity } from "../../services/intercompany/tradeSync";
import { inferLocalSupplierVoucher, localVoucherAccountId } from "../../services/intercompany/localSupplierVoucherIntent";
import {
  matchNormalIntercompanyVoucher,
  NormalVoucherMirrorError,
  type NormalVoucherAccount,
} from "../../services/intercompany/normalVoucherMatching";

export function actor(req: Request): EditIdentity {
  const companyId = Number(req.session.currentCompanyId);
  if (!Number.isSafeInteger(companyId) || !req.session.userId) {
    throw new NormalVoucherMirrorError("IC_VOUCHER_SESSION", "Select an authorized company and sign in again", 403);
  }
  return {
    initiatingCompanyId: companyId,
    actorUserId: String(req.session.userId),
    actorRole: String(req.session.currentRole || ""),
  };
}

/** Single-company supplier settlement is not a two-company money transfer.
 * Never use this path to write another company's cash, a linked ledger alias,
 * or a supplier outside the session ERP company.
 */
async function verifyLocalSupplierVoucher(req: Request, identity: EditIdentity) {
  const body = req.body;
  const entries = Array.isArray(body?.entries) ? body.entries : [];
  const validId = (value: unknown) => localVoucherAccountId(value) > 0;
  if (
    !["Payment", "Receipt"].includes(body?.voucherType) ||
    body?.intercompanyMirror != null ||
    !["bank", "ledger"].includes(body?.paymentAccountType) ||
    !validId(body?.paymentAccountId) ||
    !entries.length ||
    entries.some((row: NormalVoucherAccount) => !row || !["supplier", "ledger"].includes(row.accountType) || !validId(row.accountId)) ||
    !entries.some((row: NormalVoucherAccount) => row.accountType === "supplier")
  ) {
    throw new NormalVoucherMirrorError("IC_LOCAL_SUPPLIER_INPUT", "A local supplier voucher requires an ERP supplier, optional ordinary ledger entries, and a local bank or ledger funding account");
  }
  const [company] = await db.select({ type: companies.companyType, active: companies.active })
    .from(companies).where(eq(companies.id, identity.initiatingCompanyId)).limit(1);
  if (!company?.active || (company.type && company.type !== "erp")) {
    throw new NormalVoucherMirrorError("IC_LOCAL_SUPPLIER_COMPANY", "Local supplier settlement is available only in the active ERP company", 403);
  }
  const ids = [...new Set<number>(entries.filter((row: NormalVoucherAccount) => row.accountType === "supplier").map((row: NormalVoucherAccount) => localVoucherAccountId(row.accountId)))];
  const owned = await db.select({ id: companyScopedSuppliers.id }).from(companyScopedSuppliers)
    .where(and(eq(companyScopedSuppliers.companyId, identity.initiatingCompanyId), inArray(companyScopedSuppliers.id, ids),
      eq(companyScopedSuppliers.active, true), isNull(companyScopedSuppliers.deletedAt)));
  if (owned.length !== ids.length) {
    throw new NormalVoucherMirrorError("IC_LOCAL_SUPPLIER_SCOPE", "Every supplier must be active and owned by the selected ERP company", 403);
  }
  // The ordinary edit writer must never receive unchecked foreign ledger or
  // bank IDs, including when the additional entries are transport expenses.
  const ledgerIds = [...new Set<number>([
    ...entries.filter((row: NormalVoucherAccount) => row.accountType === "ledger").map((row: NormalVoucherAccount) => localVoucherAccountId(row.accountId)),
    ...(body.paymentAccountType === "ledger" ? [localVoucherAccountId(body.paymentAccountId)] : []),
  ])];
  if (ledgerIds.length) {
    const ownedLedgers = await db.select({ id: ledgerAccounts.id }).from(ledgerAccounts)
      .where(and(eq(ledgerAccounts.companyId, identity.initiatingCompanyId), inArray(ledgerAccounts.id, ledgerIds),
        eq(ledgerAccounts.active, true), isNull(ledgerAccounts.deletedAt)));
    if (ownedLedgers.length !== ledgerIds.length) {
      throw new NormalVoucherMirrorError("IC_LOCAL_SUPPLIER_SCOPE", "Every ledger must be active and owned by the selected ERP company", 403);
    }
  }
  if (body.paymentAccountType === "bank") {
    const [bank] = await db.select({ id: bankAccounts.id }).from(bankAccounts)
      .where(and(eq(bankAccounts.id, localVoucherAccountId(body.paymentAccountId)), eq(bankAccounts.companyId, identity.initiatingCompanyId),
        eq(bankAccounts.active, true), isNull(bankAccounts.deletedAt))).limit(1);
    if (!bank) throw new NormalVoucherMirrorError("IC_LOCAL_SUPPLIER_SCOPE", "The bank account must be active and owned by the selected ERP company", 403);
  }
}

export async function inspect(req: Request, mode: "preview" | "write" = "write") {
  const identity = actor(req);
  let localSupplierVoucher = req.body?.localSupplierVoucher === true;
  if (req.body?.localSupplierVoucher !== undefined && !localSupplierVoucher) {
    throw new NormalVoucherMirrorError("IC_LOCAL_SUPPLIER_INPUT", "Invalid local supplier voucher intent");
  }
  if (localSupplierVoucher) await verifyLocalSupplierVoucher(req, identity);
  if (!req.body || typeof req.body !== "object" || !["Payment", "Receipt"].includes(req.body.voucherType)) {
    return { identity, match: null, policyTableAvailable: true };
  }
  // The optional policy table is absent in some production ERP databases.
  // Do not turn unrelated Payment/Receipt vouchers into HTTP 500 responses.
  // An explicitly mirrored posting is separately blocked until setup is complete.
  if (!(await hasIntercompanyVoucherPoliciesTable())) {
    return { identity, match: null, policyTableAvailable: false };
  }
  // Fetch *only* relationships involving the signed-in company. Disabled
  // mappings are also detected, so they cannot bypass the paired posting
  // controls by falling through to an ordinary voucher.
  const policies = await db
    .select()
    .from(intercompanyRelationshipPolicies)
    .where(
      and(
        eq(intercompanyRelationshipPolicies.relationshipType, "container_trade"),
        or(
          eq(intercompanyRelationshipPolicies.sourceCompanyId, identity.initiatingCompanyId),
          eq(intercompanyRelationshipPolicies.destinationCompanyId, identity.initiatingCompanyId)
        )
      )
    );
  const body = req.body as {
    voucherType: string;
    paymentAccountType: string;
    paymentAccountId: number;
    entries: NormalVoucherAccount[];
  };
  // Decide local vs paired on the server even if an older browser does not
  // include the optional localSupplierVoucher field. Never infer local intent
  // for requests carrying explicit two-company transfer evidence.
  if (!localSupplierVoucher && inferLocalSupplierVoucher({
    companyId: identity.initiatingCompanyId,
    voucherType: body.voucherType,
    paymentAccountType: body.paymentAccountType,
    paymentAccountId: body.paymentAccountId,
    entries: Array.isArray(body.entries) ? body.entries : [],
    policies,
    mode,
    mirrorProvided: req.body.intercompanyMirror != null,
  })) {
    await verifyLocalSupplierVoucher(req, identity);
    localSupplierVoucher = true;
  }
  const match = matchNormalIntercompanyVoucher({
    companyId: identity.initiatingCompanyId,
    voucherType: body.voucherType,
    paymentAccount: { accountType: body.paymentAccountType, accountId: Number(body.paymentAccountId) },
    // Only verified local supplier rows are omitted from paired matching.
    // Never drop the remaining ledgers from the mapped-account checks.
    entries: Array.isArray(body.entries)
      ? body.entries.filter((row) => !localSupplierVoucher || row.accountType !== "supplier").map((row) => ({
          accountType: String(row.accountType),
          accountId: Number(row.accountId),
        }))
      : [],
    policies,
  });
  if (localSupplierVoucher && match) {
    throw new NormalVoucherMirrorError("IC_LOCAL_SUPPLIER_LINKED_LEDGER", "A mapped intercompany ledger requires the paired transfer workflow; use an ordinary local expense ledger instead");
  }
  return { identity, match, policyTableAvailable: true };
}
