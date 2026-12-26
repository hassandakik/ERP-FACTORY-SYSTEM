import { labelSet } from "@/i18n/labelSet";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { PendingLoad } from "./FactoryPendingLoadingsTypes";
import { factoryLoadingText } from "@/i18n/catalog/factory-loading";
const num = (n: unknown) => (n == null || n === "" || !Number.isFinite(Number(n)) ? null : String(Number(n)));
export const pendingLoadingColumns = defineLoadedTableColumns(
  ["loading", "customer", "proforma", "date", "bales", "weight", "notes"] as const,
  labelSet(
    {
      loading: "factory-loading.loading4",
      customer: "factory-loading.customer",
      proforma: "factory-loading.proforma",
      date: "factory-loading.started",
      bales: "factory-loading.bales3",
      weight: "factory-loading.weightKg",
      notes: "factory-loading.notes",
    },
    factoryLoadingText
  ),
  {
    loading: "number",
    customer: "text",
    proforma: "text",
    date: "date",
    bales: "number",
    weight: "number",
    notes: "text",
  },
  {
    loading: (r: PendingLoad) => num(r.id),
    customer: (r: PendingLoad) =>
      r.customerName || factoryLoadingText("factory-loading.customer3", { customerId: String(r.customerId) }),
    proforma: (r: PendingLoad) => r.proformaName || null,
    date: (r: PendingLoad) => r.loadingStartedAt?.slice(0, 10) || null,
    bales: (r: PendingLoad) => num(r.totalQtyBales),
    weight: (r: PendingLoad) => num(r.totalWeightKg),
    notes: (r: PendingLoad) => r.containerNotes || null,
  }
);
