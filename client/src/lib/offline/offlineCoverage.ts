import { formatNumber } from "@/lib/format/numbers";
import { API } from "@/lib/api/endpoints";
import { OFFLINE_API } from "@/lib/api/offlineEndpoints";
import { panelsText } from "@/i18n/catalog/panels";
/**
 * Standalone browser offline mode (Phase 15): which writes a laptop's browser
 * may save while it has no internet, and why every other write must wait.
 *
 * A write is supported only when the cloud can replay it exactly once from what
 * the person entered, with its normal checks, and report any disagreement
 * instead of overwriting (server/offline/browserSync/browserOperationKinds.ts
 * holds the same list). Everything else is refused on the laptop with a reason.
 */

export interface SupportedOfflineWrite {
  kind: string;
  stream: "payments" | "stock" | "pos" | "receiving";
  method: "POST";
  path: string;
  /** What the person sees in the queue. */
  title: string;
  /** Short label for one saved record (no notes, parties or credentials). */
  label(input: Record<string, unknown>): string;
}

function amount(value: unknown): string {
  const n = Number(value);
  return Number.isFinite(n) ? formatNumber(n, { maximumFractionDigits: 2 }) : "";
}

function sumEntries(entries: unknown): string {
  if (!Array.isArray(entries)) return "";
  const total = entries.reduce((sum, entry) => sum + (Number((entry as { amount?: unknown })?.amount) || 0), 0);
  return amount(total);
}

function lineCount(items: unknown): number {
  return Array.isArray(items) ? items.length : 0;
}

export const SUPPORTED_OFFLINE_WRITES: readonly SupportedOfflineWrite[] = Object.freeze([
  {
    kind: "voucher.payment-receipt.v1",
    stream: "payments",
    method: "POST",
    path: OFFLINE_API.paymentReceipt,
    get title() {
      return panelsText("panels.paymentReceipt");
    },
    label: (input) => `${String(input.voucherType ?? "Payment")} ${sumEntries(input.entries)}`.trim(),
  },
  {
    kind: "voucher.journal.v1",
    stream: "payments",
    method: "POST",
    path: OFFLINE_API.journal,
    get title() {
      return panelsText("panels.journalVoucherStandardUsd");
    },
    label: (input) => `${lineCount(input.entries)} line(s)`,
  },
  {
    kind: "customer.create.v1",
    stream: "payments",
    method: "POST",
    path: API.customers.list.path,
    get title() {
      return panelsText("panels.newCustomerZeroOpening");
    },
    label: () => panelsText("panels.newCustomer"),
  },
  {
    kind: "supplier.create.v1",
    stream: "payments",
    method: "POST",
    path: API.suppliers.list.path,
    get title() {
      return panelsText("panels.newSupplierZeroOpening");
    },
    label: () => panelsText("panels.newSupplier"),
  },
  {
    kind: "properties.rent-receipt.v1",
    stream: "payments",
    method: "POST",
    path: OFFLINE_API.queue.propertiesRentReceipt,
    get title() {
      return panelsText("panels.propertiesRentReceiptOrdinary");
    },
    label: () => panelsText("panels.propertiesRentReceipt"),
  },
  {
    kind: "receiving.container-offload.v1",
    stream: "receiving",
    method: "POST",
    // Local capture signature only. There is deliberately no HTTP handler.
    path: OFFLINE_API.queue.containerOffload,
    get title() {
      return panelsText("panels.containerOffloadOrdinaryErp");
    },
    label: () => panelsText("panels.containerOffload"),
  },
  {
    kind: "factory.request.v1",
    stream: "payments",
    method: "POST",
    // The dedicated typed browser handler accepts scans only.
    path: OFFLINE_API.queue.factoryScan,
    get title() {
      return panelsText("panels.factoryProductionTruckScan");
    },
    label: () => panelsText("panels.factoryScan"),
  },
  {
    kind: "stock.quick-adjust.v1",
    stream: "stock",
    method: "POST",
    path: OFFLINE_API.inventoryQuickAdjust,
    get title() {
      return panelsText("panels.stockAdjustment");
    },
    label: (input) =>
      `${input.type === "subtract" ? panelsText("panels.remove") : panelsText("panels.add")} ${amount(input.quantity)}`,
  },
  {
    kind: "stock.transfer.v1",
    stream: "stock",
    method: "POST",
    path: API.stockTransfers.root.path,
    get title() {
      return panelsText("panels.stockTransfer2");
    },
    label: (input) => `${lineCount(input.items)} line(s)`,
  },
  {
    kind: "stock.item-create.v1",
    stream: "stock",
    method: "POST",
    path: API.stockItems.list.path,
    get title() {
      return panelsText("panels.newStockItem");
    },
    label: (input) => String(input.code ?? "").slice(0, 50),
  },
  {
    kind: "pos.sale.v1",
    stream: "pos",
    method: "POST",
    path: OFFLINE_API.pos.sales,
    get title() {
      return panelsText("panels.posSale");
    },
    label: (input) => {
      const total = Array.isArray(input.items)
        ? input.items.reduce(
            (sum, item) =>
              sum +
              (Number((item as { quantity?: unknown }).quantity) || 0) *
                (Number((item as { rate?: unknown }).rate) || 0),
            0
          )
        : 0;
      return `${lineCount(input.items)} line(s) · ${amount(total)}`;
    },
  },
]);

export function supportedOfflineWrite(method: string, path: string): SupportedOfflineWrite | null {
  const upper = method.toUpperCase();
  return SUPPORTED_OFFLINE_WRITES.find((write) => write.method === upper && write.path === path) ?? null;
}

export function supportedOfflineKind(kind: string): SupportedOfflineWrite | null {
  return SUPPORTED_OFFLINE_WRITES.find((write) => write.kind === kind) ?? null;
}

export type OfflineUnavailableCategory =
  | "existing-record"
  | "pressing"
  | "files"
  | "back-office"
  | "administration"
  | "integration"
  | "credentials"
  | "not-reviewed";

interface UnavailableRule {
  category: OfflineUnavailableCategory;
  test(method: string, path: string): boolean;
  reason: string;
}

const UNAVAILABLE_RULES: readonly UnavailableRule[] = Object.freeze([
  {
    category: "credentials",
    test: (_method, path) => /\/(?:password|manager-approval|discount-approval|login|2fa|mfa)\b/.test(path),
    reason: "It needs a password or a manager's approval checked by the server at that moment.",
  },
  {
    category: "pressing",
    test: (_method, path) => path.startsWith(OFFLINE_API.factory.pressing),
    reason:
      "A pressing scan needs the machine's current assignment, the bale and the shift day from the cloud at the moment of the scan.",
  },
  {
    category: "files",
    test: (_method, path) =>
      path.startsWith(OFFLINE_API.files) || path.includes("/attachments") || path.includes("/upload"),
    reason: "Files are not kept on the laptop; upload them once the connection is back.",
  },
  {
    category: "integration",
    test: (_method, path) =>
      /^\/api\/(?:whatsapp|chatbot|git|screen-feed|email|sms|notifications|integrations)/.test(path),
    reason: "It talks to an outside service that cannot be reached offline.",
  },
  {
    category: "administration",
    test: (_method, path) =>
      /^\/api\/(?:auth|users|admin|settings|permissions|roles|companies|company|access|developer)/.test(path),
    reason: "Users, permissions and settings must change in one place only, so they need the cloud.",
  },
  {
    category: "back-office",
    test: (_method, path) =>
      /^\/api\/(?:payroll|properties|rental|accounting|fiscal|ledger-accounts|cost-centers|insurance|sp\/|erp\/payroll)/.test(
        path
      ) || /^\/api\/factory\/(?:payroll|rental|advances|production-target-bonuses|fx-agent-wallets)/.test(path),
    reason: "Payroll, rentals and month-end accounting can wait for the connection and must not conflict.",
  },
  {
    category: "existing-record",
    test: (method) => ["PUT", "PATCH", "DELETE"].includes(method.toUpperCase()),
    reason:
      "Changing or deleting an existing record needs the cloud's current version of it, so nothing is overwritten. Do it when you are back online.",
  },
]);

/** Every category of write that needs a connection, in the order shown to the user. */
export const OFFLINE_UNAVAILABLE_CATEGORIES: readonly OfflineUnavailableCategory[] = Object.freeze([
  "existing-record",
  "pressing",
  "files",
  "back-office",
  "administration",
  "integration",
  "credentials",
  "not-reviewed",
]);

export interface OfflineAvailability {
  available: boolean;
  category: OfflineUnavailableCategory | null;
  reason: string | null;
}

export function offlineAvailability(method: string, path: string): OfflineAvailability {
  if (supportedOfflineWrite(method, path)) return { available: true, category: null, reason: null };
  const rule = UNAVAILABLE_RULES.find((candidate) => candidate.test(method, path));
  return {
    available: false,
    category: rule?.category ?? "not-reviewed",
    reason:
      rule?.reason ??
      "This action has not been made safe to save offline: the server must check it when it happens. Try again when you are back online.",
  };
}
