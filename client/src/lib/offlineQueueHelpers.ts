// Extracted from ./offlineQueue.ts
import { OFFLINE_MODE_ENABLED } from "./featureFlags";
import { offlineError } from "@/lib/offline/offlineError";
import { shellText } from "@/i18n/catalog/shell";

export const QUEUE_KEY = "erp_offline_queue";

const QUEUE_WARN_THRESHOLD = 50;

export type QueueItemStatus = "pending" | "failed";

export interface QueueItem {
  id: string;
  url: string;
  method: string;
  body: string;
  description: string;
  timestamp: number;
  status: QueueItemStatus;
  failReason?: string;
  clientDate?: string;
}

export function readQueue(): QueueItem[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function writeQueue(items: QueueItem[]): void {
  localStorage.setItem(QUEUE_KEY, JSON.stringify(items));
}

export function enqueueRequest(
  url: string,
  method: string,
  body: string,
  description: string,
  clientDate?: string
): string {
  // Phase 9: the legacy localStorage format has no immutable request ID,
  // verified actor or tenant scope, and no safe replay proof. While the new
  // offline system is active, refuse to persist new writes into this format.
  // Old records remain untouched for supervised recovery.
  if (OFFLINE_MODE_ENABLED) throw offlineError("OFFLINE_LEGACY_QUEUE_BLOCKED");
  const queue = readQueue();
  const upperMethod = method.toUpperCase();

  // Dedup: for PATCH/PUT, collapse multiple edits to the same URL into one
  if (upperMethod === "PATCH" || upperMethod === "PUT") {
    const existingIdx = queue.findIndex(
      (i) => i.url === url && i.method.toUpperCase() === upperMethod && i.status === "pending"
    );
    if (existingIdx !== -1) {
      queue[existingIdx] = {
        ...queue[existingIdx],
        body,
        description,
        timestamp: Date.now(),
      };
      writeQueue(queue);
      return queue[existingIdx].id;
    }
  }

  if (upperMethod === "DELETE") {
    const filtered = queue.filter(
      (i) => !(i.url === url && i.status === "pending" && i.method.toUpperCase() !== "DELETE")
    );
    if (filtered.length !== queue.length) writeQueue(filtered);
  }

  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const item: QueueItem = {
    id,
    url,
    method: upperMethod,
    body,
    description,
    timestamp: Date.now(),
    status: "pending",
    clientDate,
  };
  const currentQueue = readQueue();
  currentQueue.push(item);
  writeQueue(currentQueue);

  if (currentQueue.length === QUEUE_WARN_THRESHOLD) {
    queueSizeWarningCallbacks.forEach((cb) => cb(currentQueue.length));
  }

  return id;
}

export function getDescriptionForRequest(url: string): string {
  const posActionLabelResult = posActionLabel(url);
  if (posActionLabelResult !== undefined) return posActionLabelResult;
  const baleOperationLabelResult = baleOperationLabel(url);
  if (baleOperationLabelResult !== undefined) return baleOperationLabelResult;
  const factoryVoucherLabelResult = factoryVoucherLabel(url);
  if (factoryVoucherLabelResult !== undefined) return factoryVoucherLabelResult;
  const supplierOperationLabelResult = supplierOperationLabel(url);
  if (supplierOperationLabelResult !== undefined) return supplierOperationLabelResult;
  if (/\/api\/factory\/workers\/\d+\/advances/.test(url)) return shellText("shell.workerAdvance");
  if (/\/api\/factory\/workers\/\d+\/documents/.test(url)) return shellText("shell.workerDocument");
  if (/\/api\/factory\/advances\/\d+\/repayments/.test(url)) return shellText("shell.advanceRepayment");
  if (/\/api\/factory\/advances\/bulk/.test(url)) return shellText("shell.bulkAdvance");
  if (/\/api\/factory\/advances/.test(url)) return shellText("shell.workerAdvance");
  if (/\/api\/factory\/workers/.test(url)) return shellText("shell.worker");
  if (/\/api\/factory\/employees\/\d+\/deposit/.test(url)) return shellText("shell.employeeDeposit");
  if (/\/api\/factory\/employees\/\d+\/withdraw/.test(url)) return shellText("shell.employeeWithdrawal");
  if (/\/api\/factory\/employees/.test(url)) return shellText("shell.employee");
  if (/\/api\/factory\/customers/.test(url)) return shellText("shell.customer");
  if (/\/api\/factory\/customer-proforma-lines/.test(url)) return shellText("shell.proformaLine");
  if (/\/api\/factory\/customer-proformas\/\d+\/apply-catalog-prices/.test(url))
    return shellText("shell.proformaCatalogPricing");
  if (/\/api\/factory\/customer-proformas\/\d+\/replace-lines/.test(url)) return shellText("shell.proformaLines");
  if (/\/api\/factory\/customer-proformas\/bulk/.test(url)) return shellText("shell.bulkProforma");
  if (/\/api\/factory\/customer-proformas/.test(url)) return shellText("shell.proforma");
  return factoryPayrollLabel(url);
}

export type SizeWarningCallback = (count: number) => void;

export const queueSizeWarningCallbacks: SizeWarningCallback[] = [];

function factoryPayrollLabel(url: string) {
  if (/\/api\/factory\/payrolls\/\d+\/mark-paid/.test(url)) return shellText("shell.payrollPayment");
  if (/\/api\/factory\/payrolls\/mark-paid-bulk/.test(url)) return shellText("shell.bulkPayrollPayment");
  if (/\/api\/factory\/payroll\/\d+\/undo/.test(url)) return shellText("shell.payrollUndo");
  if (/\/api\/factory\/payroll/.test(url)) return shellText("shell.payroll");
  if (/\/api\/factory\/alerts/.test(url)) return shellText("shell.alert");
  if (/\/api\/stock-adjustments/.test(url)) return shellText("shell.stockAdjustment2");
  if (/\/api\/stock-transfers/.test(url)) return shellText("shell.stockTransfer");
  if (/\/api\/bale-label-prints/.test(url)) return shellText("shell.labelPrint");
  if (/\/api\/bale-transfers/.test(url)) return shellText("shell.baleTransfer");
  return shellText("shell.action");
}

function posActionLabel(url: string) {
  if (/\/api\/pos\/sales/.test(url)) return shellText("shell.posSale2");
  if (/\/api\/pos\/drafts/.test(url)) return shellText("shell.posDraft");
  if (/\/api\/vouchers\/payment-receipt/.test(url)) return shellText("shell.paymentReceipt");
  if (/\/api\/vouchers\/journal/.test(url)) return shellText("shell.journalEntry");
  if (/\/api\/vouchers\/\d+\/sales/.test(url)) return shellText("shell.salesVoucherUpdate");
  if (/\/api\/vouchers/.test(url)) return shellText("shell.voucher");
  if (/\/api\/factory\/stock-entry\/remove-by-product/.test(url)) return shellText("shell.removeBalesByProduct");
  if (/\/api\/factory\/stock-entry\/remove/.test(url)) return shellText("shell.stockEntryRemoval");
  if (/\/api\/factory\/stock-entry/.test(url)) return shellText("shell.factoryStockEntry");
}

function baleOperationLabel(url: string) {
  if (/\/api\/factory\/bale-products\/\d+\/cascade-update/.test(url)) return shellText("shell.baleProductUpdate");
  if (/\/api\/factory\/bale-products/.test(url)) return shellText("shell.baleProduct");
  if (/\/api\/factory\/bales\/\d+\/assign-worker/.test(url)) return shellText("shell.workerAssignment");
  if (/\/api\/factory\/categories/.test(url)) return shellText("shell.baleCategory");
  if (/\/api\/factory\/customer-orders-loading/.test(url)) return shellText("shell.loadingOrder");
  if (/\/api\/factory\/customer-orders\/\d+\/bales\/\d+/.test(url)) return shellText("shell.baleRemoval");
  if (/\/api\/factory\/customer-orders\/\d+\/bales/.test(url)) return shellText("shell.loadingScan");
  if (/\/api\/factory\/customer-orders\/\d+\/finalize-loading/.test(url)) return shellText("shell.finalizeLoading");
  if (/\/api\/factory\/vouchers\/payment-receipt/.test(url)) return shellText("shell.factoryPayment");
}

function factoryVoucherLabel(url: string) {
  if (/\/api\/factory\/vouchers\/journal/.test(url)) return shellText("shell.factoryJournal");
  if (/\/api\/factory\/vouchers/.test(url)) return shellText("shell.factoryVoucher");
  if (/\/api\/factory\/mix-batches\/\d+\/assign-bales/.test(url)) return shellText("shell.mixBatchBaleAssignment");
  if (/\/api\/factory\/mix-batches/.test(url)) return shellText("shell.mixBatch");
  if (/\/api\/factory\/daybook\/entry\/\d+\/void/.test(url)) return shellText("shell.daybookVoid");
  if (/\/api\/factory\/daybook/.test(url)) return shellText("shell.factoryDaybook");
  if (/\/api\/factory\/supplier-payments/.test(url)) return shellText("shell.supplierPayment");
  if (/\/api\/factory\/supplier-fx-transfers/.test(url)) return shellText("shell.fxTransfer");
  if (/\/api\/factory\/suppliers\/\d+\/opening-balance/.test(url)) return shellText("shell.supplierOpeningBalance");
}

function supplierOperationLabel(url: string) {
  if (/\/api\/factory\/suppliers\/\d+\/permanent/.test(url)) return shellText("shell.supplierPermanentDelete");
  if (/\/api\/factory\/suppliers/.test(url)) return shellText("shell.supplier");
  if (/\/api\/factory\/raw-stock\/opening-balance/.test(url)) return shellText("shell.rawStockOpeningBalance");
  if (/\/api\/factory\/containers\/\d+\/other-charges\/sync/.test(url)) return shellText("shell.containerCharges");
  if (/\/api\/factory\/containers\/\d+\/reverse-offload/.test(url)) return shellText("shell.containerReverseOffload");
  if (/\/api\/factory\/containers\/import-excel/.test(url)) return shellText("shell.containerExcelImport");
  if (/\/api\/factory\/containers/.test(url)) return shellText("shell.container");
  if (/\/api\/factory\/attendance/.test(url)) return shellText("shell.attendance");
  if (/\/api\/factory\/waste/.test(url)) return shellText("shell.wasteEntry");
}
