// Extracted from ./Containers.tsx
import type { Container } from "@shared/schema";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { containersText } from "@/i18n/catalog/containers";

export const containerListFields = ["container", "supplier", "status", "importDate", "offloadDate"] as const;

export function containerListColumns(supplierNames: ReadonlyMap<number, string>) {
  return defineLoadedTableColumns(
    containerListFields,
    {
      container: containersText("containers.container2"),
      supplier: containersText("containers.supplier"),
      status: containersText("containers.status"),
      importDate: containersText("containers.importDate"),
      offloadDate: containersText("containers.offloadedDate"),
    },
    { container: "text", supplier: "text", status: "text", importDate: "date", offloadDate: "date" },
    {
      container: (row: Container) => row.containerNumber || null,
      supplier: (row: Container) => supplierNames.get(row.supplierId) ?? containersText("containers.unknown"),
      status: (row: Container) => row.status || null,
      importDate: (row: Container) => row.importDate || null,
      offloadDate: (row: Container) => row.offloadDate || null,
    }
  );
}
