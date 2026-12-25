// Extracted from ./updateSaleService.ts
import { type DbTransaction } from "../../../db";
import { vouchers } from "@shared/schema";
import { and, eq } from "drizzle-orm";
import type {
  HandlerErrorResult,
  PosEditSaleItemInput,
  SpEditAccountingContext,
  UpdatePosSaleParams,
  VoucherRow,
} from "./posEditSaleTypes";
import { voucherMutationBlockReason } from "../../../lib/migratedVoucherGuard";
import {
  validateItemsPositive,
  applyPosRoleRestrictions,
  resolveEditLocations,
  validateNewLocationBelongsToCompany,
} from "./validateEditSaleRequest";
import { baleMirrorMovementRefusal } from "../../accounting/perpetualInventory/cutoverRefusal";
import {
  assertVoucherEditableTx,
  VoucherCorrectionError,
  type VoucherEditContext,
} from "../../accounting/voucherCorrection";
import type { VoucherAuditState } from "../../../routes/helpers/voucherAuditTrail";
import { PosZmwRateError, assertZmwImportPrices } from "../posZmwRatePolicy";
import { posZmwEditUsdRows } from "./posZmwEditedAmounts";
import { validateLockedPosDaybookEdit } from "./posDaybookEditGuard";

export interface PosSaleUpdateTransactionResult {
  error?: HandlerErrorResult;
  existingVoucher?: VoucherRow;
  targetLocationId?: number;
  grandTotal?: number;
  totalQtySoldEdit?: number;
  isGoldenCoastEdit?: boolean;
  /** Phase 22 (B): the voucher before the edit, for the correction-policy audit row. */
  editBefore?: VoucherAuditState;
  auditOldItems?: Array<{
    stockItemId: number;
    quantity: string;
    rate: string;
    totalAmount: string;
  }>;
}

function checkEditedKwachaPrices(items: unknown[], lockedVoucher: typeof vouchers.$inferSelect) {
  // Edited Kwacha lines are re-priced in USD by the client at the voucher's
  // LOCKED rate; every original Kwacha price supplied must agree with it.
  const editedLines = posZmwEditUsdRows(items as PosEditSaleItemInput[]);
  if (
    editedLines.some(
      (line) =>
        line.originalCurrencyRate !== undefined &&
        line.originalCurrencyRate !== null &&
        line.originalCurrencyRate !== ""
    )
  ) {
    try {
      assertZmwImportPrices(editedLines, {
        currency: "ZMW",
        exchangeRate: lockedVoucher.exchangeRate ? String(lockedVoucher.exchangeRate) : null,
      });
    } catch (error) {
      if (error instanceof PosZmwRateError) {
        return {
          done: true as const,
          value: {
            error: { status: error.statusCode, body: { code: error.code, message: error.message } },
          } satisfies Awaited<Promise<PosSaleUpdateTransactionResult>>,
        };
      }
      throw error;
    }
  }
}

export async function preparePosSaleUpdate(
  params: UpdatePosSaleParams,
  spContext: SpEditAccountingContext,
  tx: DbTransaction
) {
  const { voucherId, currentCompanyId, userId, username, userRole, canSellNegativeStock, body } = params;
  const { isSpCompanyEdit, editSpPayableAccountId, editSpDeductionClrAccountId } = spContext;
  const {
    description,
    items,
    paymentAccountType: rawPaymentAccountType,
    paymentAccountId: rawPaymentAccountId,
    isCreditSale,
    voucherDate,
    locationId: newLocationId,
  } = body;

  if (!items || !Array.isArray(items) || items.length === 0) {
    return {
      done: true as const,
      value: { error: { status: 400, body: { message: "At least one item is required" } } } satisfies Awaited<
        Promise<PosSaleUpdateTransactionResult>
      >,
    };
  }
  validateItemsPositive(items);

  // Wave 11: a factory bale-mirror item is sold in the factory after the cut-over.
  const mirrorRefusal = await baleMirrorMovementRefusal(
    tx,
    currentCompanyId,
    items.map((item) => (item as { stockItemId?: unknown } | null)?.stockItemId),
    "pos-sale-edit"
  );
  if (mirrorRefusal)
    return {
      done: true as const,
      value: { error: { status: mirrorRefusal.status, body: { ...mirrorRefusal.body } } } satisfies Awaited<
        Promise<PosSaleUpdateTransactionResult>
      >,
    };

  const [lockedVoucher] = await tx
    .select()
    .from(vouchers)
    .where(and(eq(vouchers.id, voucherId), eq(vouchers.companyId, currentCompanyId)))
    .for("update");

  if (!lockedVoucher || lockedVoucher.deletedAt) {
    return {
      done: true as const,
      value: { error: { status: 404, body: { message: "Voucher not found" } } } satisfies Awaited<
        Promise<PosSaleUpdateTransactionResult>
      >,
    };
  }
  const editRefusal = await validateLockedPosDaybookEdit(tx, lockedVoucher, params);
  if (editRefusal)
    return {
      done: true as const,
      value: { error: editRefusal } satisfies Awaited<Promise<PosSaleUpdateTransactionResult>>,
    };
  if (lockedVoucher.currency === "ZMW") {
    // Preserve the original sale's currency and historical rate. A re-date
    // could otherwise make a new financial date silently reuse the old rate.
    if (typeof voucherDate === "string" && voucherDate !== String(lockedVoucher.voucherDate)) {
      return {
        done: true as const,
        value: {
          error: getSaleError(),
        } satisfies Awaited<Promise<PosSaleUpdateTransactionResult>>,
      };
    }
    const resolveRequestedCurrency = () => {
      const requestedCurrency = (body as { currency?: unknown }).currency;
      if (requestedCurrency !== undefined && requestedCurrency !== "ZMW") {
        return {
          done: true as const,
          value: {
            error: {
              status: 409,
              body: {
                code: "POS_ZMW_CURRENCY_LOCKED",
                message: "The original ZMW sale currency cannot be changed during an edit.",
              },
            },
          } satisfies Awaited<Promise<PosSaleUpdateTransactionResult>>,
        };
      }
      return checkEditedKwachaPrices(items, lockedVoucher);
    };
    const resolveRequestedCurrencyResult = resolveRequestedCurrency();
    if (resolveRequestedCurrencyResult !== undefined) return resolveRequestedCurrencyResult;
  }
  if (lockedVoucher.voucherType !== "Sales") {
    return {
      done: true as const,
      value: {
        error: {
          status: 400,
          body: { message: "Only Sales vouchers can be updated with this endpoint" },
        },
      } satisfies Awaited<Promise<PosSaleUpdateTransactionResult>>,
    };
  }
  const resolveVoucherBlock = async () => {
    const blockedVoucherReason = voucherMutationBlockReason(lockedVoucher);
    if (blockedVoucherReason) {
      return {
        done: true as const,
        value: { error: { status: 403, body: { message: blockedVoucherReason } } } satisfies Awaited<
          Promise<PosSaleUpdateTransactionResult>
        >,
      };
    }

    const restrictionResult = applyPosRoleRestrictions(userRole, newLocationId, lockedVoucher.locationId);
    if ("error" in restrictionResult)
      return {
        done: true as const,
        value: restrictionResult satisfies Awaited<Promise<PosSaleUpdateTransactionResult>>,
      };

    // Phase 22 (B), PE9/G4: the correction policy — an open-period edit is audited
    // below in this transaction; a sale dated (or re-dated) in a closed period is
    // refused with 409 VOUCHER_CLOSED_PERIOD_REVERSE_INSTEAD (reverse it instead).
    let editContext: VoucherEditContext;
    try {
      editContext = await assertVoucherEditableTx(tx, voucherId, {
        companyId: currentCompanyId,
        newVoucherDate: resolveNewVoucherDate(voucherDate),
      });
    } catch (error: unknown) {
      if (error instanceof VoucherCorrectionError) {
        return {
          done: true as const,
          value: { error: { status: error.statusCode, body: error.body() } } satisfies Awaited<
            Promise<PosSaleUpdateTransactionResult>
          >,
        };
      }
      throw error;
    }

    if (!lockedVoucher.locationId) {
      return {
        done: true as const,
        value: { error: { status: 400, body: { message: "Existing sale is missing a location" } } } satisfies Awaited<
          Promise<PosSaleUpdateTransactionResult>
        >,
      };
    }

    const { targetLocationId, oldLocationId, locationChanged } = resolveEditLocations(
      lockedVoucher.locationId,
      newLocationId
    );

    if (locationChanged) {
      const newLocationResult = await validateNewLocationBelongsToCompany(
        targetLocationId,
        oldLocationId,
        currentCompanyId,
        tx
      );
      if ("error" in newLocationResult)
        return {
          done: true as const,
          value: newLocationResult satisfies Awaited<Promise<PosSaleUpdateTransactionResult>>,
        };
    }
    return {
      done: false as const,
      voucherId,
      currentCompanyId,
      userId,
      username,
      canSellNegativeStock,
      isSpCompanyEdit,
      editSpPayableAccountId,
      editSpDeductionClrAccountId,
      description,
      items,
      rawPaymentAccountType,
      rawPaymentAccountId,
      isCreditSale,
      voucherDate,
      lockedVoucher,
      editContext,
      targetLocationId,
      oldLocationId,
      locationChanged,
    };
  };
  return await resolveVoucherBlock();
}

function getSaleError() {
  return {
    status: 409,
    body: {
      code: "POS_ZMW_REDATE_REQUIRES_REVERSAL",
      message: "Reverse and rebook a Kwacha sale to change its date and rate.",
    },
  };
}

function resolveNewVoucherDate(voucherDate: unknown) {
  return typeof voucherDate === "string" ? voucherDate : null;
}
