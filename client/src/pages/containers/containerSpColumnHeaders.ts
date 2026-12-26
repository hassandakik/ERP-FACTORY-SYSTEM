import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { SpContainerRowView } from "./useContainerSpViewControls";
import { containersText } from "@/i18n/catalog/containers";

const text = (value: string | null | undefined) => (value && value.trim() ? value : null);
const day = (value: string | null | undefined) =>
  value && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null;

/*
 * Supplier Partner /containers merges /api/sp/containers (every SP container of
 * the SP company, no limit) with the company's complete active ERP container
 * list. Rules run on that merged array after the search, status and supplier
 * controls. Total (USD) is not a facet: its export is gated by the container
 * cost role, so a facet would reveal what the export hides.
 */
export const spContainerColumns = defineLoadedTableColumns(
  ["container", "supplier", "status", "date"] as const,
  {
    get container() {
      return containersText("containers.container2");
    },
    get supplier() {
      return containersText("containers.supplier");
    },
    get status() {
      return containersText("containers.status");
    },
    get date() {
      return containersText("containers.date");
    },
  },
  { container: "text", supplier: "text", status: "text", date: "date" },
  {
    container: (row: SpContainerRowView) => text(row.displayName),
    supplier: (row: SpContainerRowView) => text(row.supplierName),
    status: (row: SpContainerRowView) => text(row.statusLabel),
    date: (row: SpContainerRowView) => day(row.date),
  }
);
