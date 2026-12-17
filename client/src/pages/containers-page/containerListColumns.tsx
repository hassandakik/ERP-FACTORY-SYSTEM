// Extracted from ./Containers.tsx
import type { Container } from "@shared/schema";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";

export const containerListFields = ["container", "supplier", "status", "importDate", "offloadDate"] as const;

export function containerListColumns(supplierNames: ReadonlyMap<number, string>) {
  return defineLoadedTableColumns(
    containerListFields,
    {
      container: "Container",
      supplier: "Supplier",
      status: "Status",
      importDate: "Import Date",
      offloadDate: "Offloaded Date",
    },
    { container: "text", supplier: "text", status: "text", importDate: "date", offloadDate: "date" },
    {
      container: (row: Container) => row.containerNumber || null,
      supplier: (row: Container) => supplierNames.get(row.supplierId) ?? "Unknown",
      status: (row: Container) => row.status || null,
      importDate: (row: Container) => row.importDate || null,
      offloadDate: (row: Container) => row.offloadDate || null,
    }
  );
}
