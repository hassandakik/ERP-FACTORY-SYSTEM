import { useMemo, useState } from "react";
import type { Company } from "@/contexts/CompanyContext";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { MhdMatches } from "@shared/mhdInventory";
import type { InventoryItem } from "../locationInventoryTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryText, locationInventoryCatalog } from "@/i18n/catalog/location-inventory";

export type MhdRow = Pick<InventoryItem, "stockItemId" | "stockItemCode" | "stockItemName">;

export function MhdCoverage({ rows, companies, data }: { rows: MhdRow[]; companies: Company[]; data: MhdMatches }) {
  const { t, tNode } = useModuleTranslation(locationInventoryCatalog);
  const [limit, setLimit] = useState(50);
  const issues = useMemo(
    () =>
      rows.flatMap((row) => {
        const links = data.items[row.stockItemId];
        const missing = companies.flatMap((company) => {
          const link = links?.[company.id];
          if (typeof link === "number") return [];
          return [
            company.name +
              " · " +
              (link === "conflict"
                ? locationInventoryText("location-inventory.conflictingCodes")
                : locationInventoryText("location-inventory.noMatch")),
          ];
        });
        return missing.length ? [{ row, missing }] : [];
      }),
    [rows, companies, data]
  );
  if (!rows.length) return <span>{t("location-inventory.openInventoryToCheck")}</span>;
  const summary = locationInventoryText("location-inventory.numberCountMatched", {
    number: rows.length - issues.length,
    count: rows.length,
  });
  if (!issues.length) return <span className="text-success">{summary}</span>;
  return (
    <Popover onOpenChange={() => setLimit(50)}>
      <PopoverTrigger asChild>
        <Button size="sm" variant="outline">
          {tNode("location-inventory.review", { summary })}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="max-h-[50vh] w-80 max-w-[90vw] overflow-auto text-xs">
        <strong>{t("location-inventory.unmatchedItems")}</strong>
        {issues.slice(0, limit).map(({ row, missing }) => (
          <div className="border-t py-2" key={row.stockItemId}>
            <div>
              {row.stockItemCode} · {row.stockItemName}
            </div>
            {missing.map((reason, i) => (
              <div key={i} className="text-muted-foreground">
                {reason}
              </div>
            ))}
          </div>
        ))}
        {limit < issues.length && (
          <Button size="sm" onClick={() => setLimit(limit + 50)}>
            {t("location-inventory.showMore")}
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}
