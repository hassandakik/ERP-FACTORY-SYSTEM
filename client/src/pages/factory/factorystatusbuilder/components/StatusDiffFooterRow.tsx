import type { CellValue } from "../types";
import { fmt } from "../utils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySetupCatalog } from "@/i18n/catalog/factory-setup";

/** Footer "DIFFERENCE" row, aligned with the visible columns. */
export function StatusDiffFooterRow({
  diffRow,
  columnIds,
  hiddenColumnIds,
}: {
  diffRow: Array<CellValue | "#REF!" | "#CYCLE!">;
  columnIds: string[];
  hiddenColumnIds: string[];
}) {
  const { t } = useModuleTranslation(factorySetupCatalog);
  return (
    <tr className="bg-amber-500/[0.10] dark:bg-amber-950/35">
      <td className="border-t-2 border-e border-warning-soft-border px-4 py-3">
        <span className="text-xs font-semibold text-warning-soft-foreground">{t("factory-setup.difference")}</span>
      </td>
      {diffRow.map((val, ci) => {
        const isNeg = typeof val === "number" && val < 0;
        return (
          <td
            key={ci}
            className={`border-t-2 border-e border-warning-soft-border px-3 py-3 text-center text-sm font-bold tabular-nums ${hiddenColumnIds.includes(columnIds[ci]) ? "hidden" : ""}`}
            data-testid={`sb-footer-diff-${ci}`}
          >
            <span className={isNeg ? "text-destructive-soft-foreground" : "text-warning-soft-foreground"}>
              {fmt(val)}
            </span>
          </td>
        );
      })}
      <td className="border border-border" />
    </tr>
  );
}
