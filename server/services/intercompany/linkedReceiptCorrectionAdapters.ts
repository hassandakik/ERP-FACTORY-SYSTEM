import type { DbTransaction } from "../../db";
import { receiveInventoryAtValue } from "../../inventoryHelper";
import { postErpVoucherTx } from "../accounting/erp-voucher-posting/erpVoucherPosting";
import { createDatabaseStockMovementAdapter } from "../inventory/databaseStockMovementAdapter";
import type { StockMovementAdapter } from "../inventory/stockMovementIntegrityService";
import type { applyInitialLinkedReceiptCorrectionTx } from "./applyInitialLinkedReceiptCorrectionTx";

type Dependencies = Parameters<typeof applyInitialLinkedReceiptCorrectionTx>[2];

/**
 * Binds all production persistence ports to the SAME already authorized
 * transaction. No public route, company impersonation or lifecycle permission
 * is provided here. That authority must be resolved before binding the ports.
 */
export function bindLinkedReceiptCorrectionAdapters(tx: DbTransaction): Dependencies {
  const adapter = createDatabaseStockMovementAdapter();
  // Do not accept a different transaction through the structural ports.
  const same = (received: unknown) => {
    if (received !== tx) throw new Error("Linked receipt correction must use one transaction");
  };
  const stock: StockMovementAdapter = {
    findExisting: ({tx: caller,...args}) => { same(caller); return adapter.findExisting({tx,...args}); },
    validateOwnership: ({tx: caller,...args}) => { same(caller); return adapter.validateOwnership({tx,...args}); },
    lockBalances: ({tx: caller,...args}) => { same(caller); return adapter.lockBalances({tx,...args}); },
    appendMovements: ({tx: caller,...args}) => { same(caller); return adapter.appendMovements({tx,...args}); },
    recordIdempotency: ({tx: caller,...args}) => { same(caller); return adapter.recordIdempotency({tx,...args}); },
    recordAudit: ({tx: caller,...args}) => { same(caller); return adapter.recordAudit({tx,...args}); },
  };
  return {
    stock,
    receive: (input) => receiveInventoryAtValue(tx,{...input,captureExactReceiptImage:true}),
    journals: (input) => postErpVoucherTx(tx,input),
  };
}
