// Extracted from ./normalIntercompanyVoucherRoutes.ts
import type { Request } from "express";
import { and, eq, or } from "drizzle-orm";
import { intercompanyRelationshipPolicies } from "@shared/schema";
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

export async function inspect(req: Request) {
  const identity = actor(req);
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
    entries: Array.isArray(body.entries)
      ? body.entries.map((row) => ({
          accountType: String(row.accountType),
          accountId: Number(row.accountId),
        }))
      : [],
    policies,
  });
  return { identity, match, policyTableAvailable: true };
}
