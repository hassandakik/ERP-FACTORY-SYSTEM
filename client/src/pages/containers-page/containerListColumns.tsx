// Extracted from ./Containers.tsx
import type { Container } from "@shared/schema";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { containersText } from "@/i18n/catalog/containers";

export const containerListFields = ["container", "supplier", "status", "importDate", "offloadDate"] as const;

export function containerListColumns(supplierNames: ReadonlyMap<number, string>, t: typeof containersText) {
  return defineLoadedTableColumns(
    containerListFields,
    {
      container: t("containers.container2"),
      supplier: t("containers.supplier"),
      status: t("containers.status"),
      importDate: t("containers.importDate"),
      offloadDate: t("containers.offloadedDate"),
    },
    { container: "text", supplier: "text", status: "text", importDate: "date", offloadDate: "date" },
    {
      container: (row: Container) => row.containerNumber || null,
      supplier: (row: Container) => supplierNames.get(row.supplierId) ?? t("containers.unknown"),
      status: (row: Container) => row.status || null,
      importDate: (row: Container) => row.importDate || null,
      offloadDate: (row: Container) => row.offloadDate || null,
    }
  );
}
