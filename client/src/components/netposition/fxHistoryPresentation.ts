import { formatNumber } from "@/lib/format";
import { dashboardText } from "@/i18n/catalog/dashboard";
export interface FxActivityEntry {
  id: string;
  kind: "voucher" | "rate" | "container" | "supplier_payment" | "supplier_transfer";
  date: string;
  reference: string;
  description: string;
  currency: string;
  nativeAmount: string | null;
  usdAmount: string | null;
  rate: string | null;
  voucherId: number | null;
  sourceKey: string | null;
}
export const num = (value: string | null) =>
  value !== null && Number.isFinite(Number(value)) ? formatNumber(Number(value), { maximumFractionDigits: 8 }) : "—";
export const color = (value: number) =>
  value > 0 ? "text-success-soft-foreground" : value < 0 ? "text-destructive-soft-foreground" : "text-foreground";
export const eventLabels: Record<FxActivityEntry["kind"], string> = {
  get voucher() {
    return dashboardText("dashboard.voucher");
  },
  get rate() {
    return dashboardText("dashboard.savedRate");
  },
  get container() {
    return dashboardText("dashboard.container");
  },
  get supplier_payment() {
    return dashboardText("dashboard.supplierPayment");
  },
  get supplier_transfer() {
    return dashboardText("dashboard.supplierTransfer");
  },
};
export function sourceLink(key: string | null | undefined, factory: boolean): string | null {
  if (!key) return null;
  const [kind, rawId] = key.split(":");
  const id = Number(rawId);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  if (kind === "ledger") return `${factory ? "/factory" : ""}/ledger-monthly/${id}`;
  if (kind === "bank") return factory ? "/factory/accounts" : "/accounts";
  if (kind === "customer") return factory ? `/factory/parties?section=customers&customerId=${id}` : "/customers";
  if (kind === "supplier") return factory ? `/factory/parties?section=suppliers&supplierId=${id}` : "/suppliers";
  return null;
}
