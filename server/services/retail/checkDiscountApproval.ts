import { retailDiscountApprovals } from "@shared/schema";
import { and, eq } from "drizzle-orm";
import { db } from "../../db";
import { getErrorMessage } from "../../lib/httpHandlers";
import {
  approvalCoversRequest,
  type evaluateRetailDiscountPolicy,
  ExpiredRetailApprovalTokenError,
  retailApprovalFingerprint,
  verifyRetailApprovalToken,
} from "./retailDiscountApproval";
import type { RetailSaleInput, RetailSaleLineRequest } from "./retail-sale/retailSaleService";

interface DiscountedCart {
  companyId: number;
  userId: string;
  requestedLines: RetailSaleLineRequest[];
  orderDiscount: NonNullable<RetailSaleInput["orderDiscount"]>;
  effectiveDiscountPercent: number;
  hasPriceOverride: boolean;
  reasons: ReturnType<typeof evaluateRetailDiscountPolicy>["reasons"];
  discountLimitPercent: number;
}

function coversCashierApproval(
  payload: ReturnType<typeof verifyRetailApprovalToken>,
  request: {
    companyId: number;
    userId: string;
    fingerprint: string;
    effectiveDiscountPercent: number;
    hasPriceOverride: boolean;
  }
): boolean {
  const { companyId, userId, fingerprint, effectiveDiscountPercent, hasPriceOverride } = request;
  return (
    payload.companyId === companyId &&
    payload.cashierUserId === userId &&
    payload.fingerprint === fingerprint &&
    approvalCoversRequest(payload, {
      companyId,
      cashierUserId: userId,
      effectiveDiscountPercent,
      hasPriceOverride,
    })
  );
}

/** The manager's approval of the cart's discounts, null when it needs none, or the body of the 428 refusal. */
export async function checkDiscountApproval(
  requiresApproval: boolean,
  approvalToken: string | null | undefined,
  cart: DiscountedCart
) {
  if (!requiresApproval) return { approval: null };
  const { companyId, userId, effectiveDiscountPercent, hasPriceOverride } = cart;
  if (!approvalToken) {
    return {
      refusal: {
        code: "DISCOUNT_APPROVAL_REQUIRED",
        message: "A manager must approve this discount or price override",
        reasons: cart.reasons,
        discountLimitPercent: cart.discountLimitPercent,
        effectiveDiscountPercent,
      },
    };
  }
  let payload: ReturnType<typeof verifyRetailApprovalToken>;
  try {
    payload = verifyRetailApprovalToken(approvalToken);
  } catch (error) {
    const expired = error instanceof ExpiredRetailApprovalTokenError;
    return {
      refusal: {
        code: expired ? "DISCOUNT_APPROVAL_EXPIRED" : "DISCOUNT_APPROVAL_INVALID",
        message: getErrorMessage(error),
      },
    };
  }
  const fingerprint = retailApprovalFingerprint(cart.requestedLines, cart.orderDiscount);
  if (!coversCashierApproval(payload, { companyId, userId, fingerprint, effectiveDiscountPercent, hasPriceOverride })) {
    return {
      refusal: {
        code: "DISCOUNT_APPROVAL_INVALID",
        message:
          "This approval was issued for a different cart, cashier or company — ask the manager to approve again.",
      },
    };
  }
  const [record] = await db
    .select({ id: retailDiscountApprovals.id })
    .from(retailDiscountApprovals)
    .where(and(eq(retailDiscountApprovals.companyId, companyId), eq(retailDiscountApprovals.tokenId, payload.tokenId)))
    .limit(1);
  if (!record) {
    return { refusal: { code: "DISCOUNT_APPROVAL_INVALID", message: "Approval record not found" } };
  }
  return {
    approval: {
      approvalId: record.id,
      approvedByUserId: payload.managerUserId,
      approvedByName: payload.managerName,
    },
  };
}
