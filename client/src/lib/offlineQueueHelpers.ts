// Extracted from ./offlineQueue.ts
import { OFFLINE_MODE_ENABLED } from "./featureFlags";
import { offlineError } from "@/lib/offline/offlineError";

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
  if (/\/api\/factory\/workers\/\d+\/advances/.test(url)) return "Worker Advance";
  if (/\/api\/factory\/workers\/\d+\/documents/.test(url)) return "Worker Document";
  if (/\/api\/factory\/advances\/\d+\/repayments/.test(url)) return "Advance Repayment";
  if (/\/api\/factory\/advances\/bulk/.test(url)) return "Bulk Advance";
  if (/\/api\/factory\/advances/.test(url)) return "Worker Advance";
  if (/\/api\/factory\/workers/.test(url)) return "Worker";
  if (/\/api\/factory\/employees\/\d+\/deposit/.test(url)) return "Employee Deposit";
  if (/\/api\/factory\/employees\/\d+\/withdraw/.test(url)) return "Employee Withdrawal";
  if (/\/api\/factory\/employees/.test(url)) return "Employee";
  if (/\/api\/factory\/customers/.test(url)) return "Customer";
  if (/\/api\/factory\/customer-proforma-lines/.test(url)) return "Proforma Line";
  if (/\/api\/factory\/customer-proformas\/\d+\/apply-catalog-prices/.test(url)) return "Proforma Catalog Pricing";
  if (/\/api\/factory\/customer-proformas\/\d+\/replace-lines/.test(url)) return "Proforma Lines";
  if (/\/api\/factory\/customer-proformas\/bulk/.test(url)) return "Bulk Proforma";
  if (/\/api\/factory\/customer-proformas/.test(url)) return "Proforma";
  return factoryPayrollLabel(url);
}

export type SizeWarningCallback = (count: number) => void;

export const queueSizeWarningCallbacks: SizeWarningCallback[] = [];

function factoryPayrollLabel(url: string) {
  if (/\/api\/factory\/payrolls\/\d+\/mark-paid/.test(url)) return "Payroll Payment";
  if (/\/api\/factory\/payrolls\/mark-paid-bulk/.test(url)) return "Bulk Payroll Payment";
  if (/\/api\/factory\/payroll\/\d+\/undo/.test(url)) return "Payroll Undo";
  if (/\/api\/factory\/payroll/.test(url)) return "Payroll";
  if (/\/api\/factory\/alerts/.test(url)) return "Alert";
  if (/\/api\/stock-adjustments/.test(url)) return "Stock Adjustment";
  if (/\/api\/stock-transfers/.test(url)) return "Stock Transfer";
  if (/\/api\/bale-label-prints/.test(url)) return "Label Print";
  if (/\/api\/bale-transfers/.test(url)) return "Bale Transfer";
  return "Action";
}

function posActionLabel(url: string) {
  if (/\/api\/pos\/sales/.test(url)) return "POS Sale";
  if (/\/api\/pos\/drafts/.test(url)) return "POS Draft";
  if (/\/api\/vouchers\/payment-receipt/.test(url)) return "Payment / Receipt";
  if (/\/api\/vouchers\/journal/.test(url)) return "Journal Entry";
  if (/\/api\/vouchers\/\d+\/sales/.test(url)) return "Sales Voucher Update";
  if (/\/api\/vouchers/.test(url)) return "Voucher";
  if (/\/api\/factory\/stock-entry\/remove-by-product/.test(url)) return "Remove Bales by Product";
  if (/\/api\/factory\/stock-entry\/remove/.test(url)) return "Stock Entry Removal";
  if (/\/api\/factory\/stock-entry/.test(url)) return "Factory Stock Entry";
}

function baleOperationLabel(url: string) {
  if (/\/api\/factory\/bale-products\/\d+\/cascade-update/.test(url)) return "Bale Product Update";
  if (/\/api\/factory\/bale-products/.test(url)) return "Bale Product";
  if (/\/api\/factory\/bales\/\d+\/assign-worker/.test(url)) return "Worker Assignment";
  if (/\/api\/factory\/categories/.test(url)) return "Bale Category";
  if (/\/api\/factory\/customer-orders-loading/.test(url)) return "Loading Order";
  if (/\/api\/factory\/customer-orders\/\d+\/bales\/\d+/.test(url)) return "Bale Removal";
  if (/\/api\/factory\/customer-orders\/\d+\/bales/.test(url)) return "Loading Scan";
  if (/\/api\/factory\/customer-orders\/\d+\/finalize-loading/.test(url)) return "Finalize Loading";
  if (/\/api\/factory\/vouchers\/payment-receipt/.test(url)) return "Factory Payment";
}

function factoryVoucherLabel(url: string) {
  if (/\/api\/factory\/vouchers\/journal/.test(url)) return "Factory Journal";
  if (/\/api\/factory\/vouchers/.test(url)) return "Factory Voucher";
  if (/\/api\/factory\/mix-batches\/\d+\/assign-bales/.test(url)) return "Mix Batch Bale Assignment";
  if (/\/api\/factory\/mix-batches/.test(url)) return "Mix Batch";
  if (/\/api\/factory\/daybook\/entry\/\d+\/void/.test(url)) return "Daybook Void";
  if (/\/api\/factory\/daybook/.test(url)) return "Factory Daybook";
  if (/\/api\/factory\/supplier-payments/.test(url)) return "Supplier Payment";
  if (/\/api\/factory\/supplier-fx-transfers/.test(url)) return "FX Transfer";
  if (/\/api\/factory\/suppliers\/\d+\/opening-balance/.test(url)) return "Supplier Opening Balance";
}

function supplierOperationLabel(url: string) {
  if (/\/api\/factory\/suppliers\/\d+\/permanent/.test(url)) return "Supplier Permanent Delete";
  if (/\/api\/factory\/suppliers/.test(url)) return "Supplier";
  if (/\/api\/factory\/raw-stock\/opening-balance/.test(url)) return "Raw Stock Opening Balance";
  if (/\/api\/factory\/containers\/\d+\/other-charges\/sync/.test(url)) return "Container Charges";
  if (/\/api\/factory\/containers\/\d+\/reverse-offload/.test(url)) return "Container Reverse Offload";
  if (/\/api\/factory\/containers\/import-excel/.test(url)) return "Container Excel Import";
  if (/\/api\/factory\/containers/.test(url)) return "Container";
  if (/\/api\/factory\/attendance/.test(url)) return "Attendance";
  if (/\/api\/factory\/waste/.test(url)) return "Waste Entry";
}
