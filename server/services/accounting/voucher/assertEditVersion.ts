/**
 * Refuses an edit made against an older version of a document with 409
 * STALE_DOCUMENT (voucherEditVersion.ts). Call these after locking the row, so
 * the answer cannot change before the edit is written.
 */
import type { DbTransaction } from "../../../db";
import { logger } from "../../../lib/logger";
import { VoucherCorrectionError } from "../requireExternallyEditableVoucher";
import {
  STALE_DOCUMENT_CODE,
  STALE_DOCUMENT_MESSAGE,
  readPurchaseOrderEditVersion,
  readVoucherEditVersion,
} from "./voucherEditVersion";

export interface EditVersionCheck {
  /** The version the client loaded; undefined for a client that sends none. */
  expectedVersion: string | undefined;
  /** The route, for the log line of an edit that sends no version. */
  route: string;
}

type Executor = Pick<DbTransaction, "execute">;

export async function assertCurrentVoucherVersion(
  executor: Executor,
  voucher: { id: number; companyId: number },
  check: EditVersionCheck
): Promise<void> {
  if (check.expectedVersion === undefined) {
    logger.info("Voucher edit without a version check", {
      module: "vouchers",
      action: "edit-without-version",
      route: check.route,
      voucherId: voucher.id,
      companyId: voucher.companyId,
    });
    return;
  }
  const currentVersion = await readVoucherEditVersion(executor, voucher.id, voucher.companyId);
  if (currentVersion !== check.expectedVersion) {
    throw new VoucherCorrectionError(409, STALE_DOCUMENT_CODE, STALE_DOCUMENT_MESSAGE, {
      voucherId: voucher.id,
      currentVersion,
    });
  }
}

export async function assertCurrentPurchaseOrderVersion(
  executor: Executor,
  purchaseOrder: { id: number; companyId: number },
  check: EditVersionCheck
): Promise<void> {
  if (check.expectedVersion === undefined) {
    logger.info("Purchase order edit without a version check", {
      module: "containers",
      action: "edit-without-version",
      route: check.route,
      purchaseOrderId: purchaseOrder.id,
      companyId: purchaseOrder.companyId,
    });
    return;
  }
  const currentVersion = await readPurchaseOrderEditVersion(executor, purchaseOrder.id, purchaseOrder.companyId);
  if (currentVersion !== check.expectedVersion) {
    throw new VoucherCorrectionError(409, STALE_DOCUMENT_CODE, STALE_DOCUMENT_MESSAGE, {
      purchaseOrderId: purchaseOrder.id,
      currentVersion,
    });
  }
}
