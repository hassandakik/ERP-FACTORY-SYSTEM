// Extracted from ./normalIntercompanyVoucherRoutes.ts
import type { Request } from "express";
import { and, eq, or, inArray, isNull } from "drizzle-orm";
import { companies, intercompanyRelationshipPolicies } from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import { db } from "../../db";
import { hasIntercompanyVoucherPoliciesTable } from "../../lib/intercompanyTradeAvailability";
import { type EditIdentity } from "../../services/intercompany/tradeSync";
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

/** Explicit single-company supplier settlement is not a two-company money transfer.
 * Never use this path to write another company's cash, a linked ledger alias,
 * or a supplier outside the session ERP company.
 */
async function verifyLocalSupplierVoucher(req: Request, identity: EditIdentity) {
  const body = req.body;
  const entries = Array.isArray(body?.entries) ? body.entries : [];
  const validId = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value > 0;
  if (
    !["Payment", "Receipt"].includes(body?.voucherType) ||
    body?.intercompanyMirror != null ||
    !["bank", "ledger"].includes(body?.paymentAccountType) ||
    !validId(body?.paymentAccountId) ||
    !entries.length ||
    entries.some((row: NormalVoucherAccount) => !row || row.accountType !== "supplier" || !validId(row.accountId))
  ) {
    throw new NormalVoucherMirrorError("IC_LOCAL_SUPPLIER_INPUT", "A local supplier voucher must contain only ERP supplier entries and a local bank or ledger account");
  }
  const [company] = await db.select({ type: companies.companyType, active: companies.active })
    .from(companies).where(eq(companies.id, identity.initiatingCompanyId)).limit(1);
  if (!company?.active || (company.type && company.type !== "erp")) {
    throw new NormalVoucherMirrorError("IC_LOCAL_SUPPLIER_COMPANY", "Local supplier settlement is available only in the active ERP company", 403);
  }
  const ids = [...new Set<number>(entries.map((row: NormalVoucherAccount) => row.accountId))];
  const owned = await db.select({ id: companyScopedSuppliers.id }).from(companyScopedSuppliers)
    .where(and(eq(companyScopedSuppliers.companyId, identity.initiatingCompanyId), inArray(companyScopedSuppliers.id, ids),
      eq(companyScopedSuppliers.active, true), isNull(companyScopedSuppliers.deletedAt)));
  if (owned.length !== ids.length) {
    throw new NormalVoucherMirrorError("IC_LOCAL_SUPPLIER_SCOPE", "Every supplier must be active and owned by the selected ERP company", 403);
  }
}

export async function inspect(req: Request) {
  const identity = actor(req);
  const localSupplierVoucher = req.body?.localSupplierVoucher === true;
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
  const match = matchNormalIntercompanyVoucher({
    companyId: identity.initiatingCompanyId,
    voucherType: body.voucherType,
    paymentAccount: { accountType: body.paymentAccountType, accountId: Number(body.paymentAccountId) },
    // The local supplier path is explicitly authorized above. Still check the
    // funding account against linked ledger aliases before passing to ordinary posting.
    entries: localSupplierVoucher ? [] : Array.isArray(body.entries)
      ? body.entries.map((row) => ({
          accountType: String(row.accountType),
          accountId: Number(row.accountId),
        }))
      : [],
    policies,
  });
  return { identity, match, policyTableAvailable: true };
}
