import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { PendingLoad } from "./FactoryPendingLoadingsTypes";
const num = (n: unknown) => n == null || n === "" || !Number.isFinite(Number(n)) ? null : String(Number(n));
export const pendingLoadingColumns = defineLoadedTableColumns(
  ["loading", "customer", "proforma", "date", "bales", "weight", "notes"] as const,
  { loading: "Loading #", customer: "Customer", proforma: "Proforma", date: "Started", bales: "Bales", weight: "Weight (kg)", notes: "Notes" },
  { loading: "number", customer: "text", proforma: "text", date: "date", bales: "number", weight: "number", notes: "text" },
  {
    loading: (r: PendingLoad) => num(r.id), customer: (r: PendingLoad) => r.customerName || "Customer #" + r.customerId,
    proforma: (r: PendingLoad) => r.proformaName || null, date: (r: PendingLoad) => r.loadingStartedAt?.slice(0,10) || null,
    bales: (r: PendingLoad) => num(r.totalQtyBales), weight: (r: PendingLoad) => num(r.totalWeightKg),
    notes: (r: PendingLoad) => r.containerNotes || null,
  }
);
