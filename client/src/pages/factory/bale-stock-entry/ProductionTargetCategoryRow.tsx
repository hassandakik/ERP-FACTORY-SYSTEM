import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { TableRow, TableCell } from "@/components/ui/table";
import { ChevronDown } from "lucide-react";
import { useFactoryProductionTargetsState } from "./useFactoryProductionTargetsState";
import { type ProductionGroup } from "../factoryProductionTargetsModel";

export function ProductionTargetCategoryRow({
  groupIndex,
  daily,
  collapsedGroups,
  group,
  setCollapsedGroups,
}: Pick<ReturnType<typeof useFactoryProductionTargetsState>, "collapsedGroups" | "setCollapsedGroups"> & {
  groupIndex: number;
  daily: boolean;
  group: ProductionGroup;
}) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <TableRow className={`pt-category-row pt-category-row--${groupIndex % 4}`}>
      <TableCell colSpan={daily ? 7 : 6} className="py-2">
        <button
          type="button"
          className="pt-category-toggle"
          aria-expanded={!collapsedGroups.has(group.label)}
          aria-label={t(
            collapsedGroups.has(group.label)
              ? "factory-production.expandCategory"
              : "factory-production.collapseCategory",
            { category: group.label || t("factory-production.uncategorized") }
          )}
          onClick={() =>
            setCollapsedGroups((previous) => {
              const next = new Set(previous);
              if (next.has(group.label)) next.delete(group.label);
              else next.add(group.label);
              return next;
            })
          }
        >
          <span className="flex items-center gap-2.5">
            <ChevronDown
              className={`h-4 w-4 transition-transform ${collapsedGroups.has(group.label) ? "-rotate-90" : ""}`}
            />
            <span className="text-sm font-bold">{group.label || "—"}</span>
          </span>
          <span className="pt-category-count">{group.rows.length}</span>
        </button>
      </TableCell>
    </TableRow>
  );
}
