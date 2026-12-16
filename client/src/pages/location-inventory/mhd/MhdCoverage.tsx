import { useMemo, useState } from "react";
import type { Company } from "@/contexts/CompanyContext";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { MhdMatches } from "@shared/mhdInventory";
import type { InventoryItem } from "../locationInventoryTypes";

export type MhdRow = Pick<InventoryItem, "stockItemId" | "stockItemCode" | "stockItemName">;

export function MhdCoverage({ rows, companies, data }: { rows: MhdRow[]; companies: Company[]; data: MhdMatches }) {
  const [limit, setLimit] = useState(50);
  const issues = useMemo(
    () =>
      rows.flatMap((row) => {
        const links = data.items[row.stockItemId];
        const missing = companies.flatMap((company) => {
          const link = links?.[company.id];
          if (typeof link === "number") return [];
          return [company.name + " · " + (link === "conflict" ? "Conflicting codes" : "No match")];
        });
        return missing.length ? [{ row, missing }] : [];
      }),
    [rows, companies, data]
  );
  if (!rows.length) return <span>Open inventory to check matches</span>;
  const summary = rows.length - issues.length + " / " + rows.length + " matched";
  if (!issues.length) return <span className="text-emerald-700 dark:text-emerald-400">{summary}</span>;
  return (
    <Popover onOpenChange={() => setLimit(50)}>
      <PopoverTrigger asChild>
        <Button size="sm" variant="outline">
          {summary} · Review
        </Button>
      </PopoverTrigger>
      <PopoverContent className="max-h-[50vh] w-80 max-w-[90vw] overflow-auto text-xs">
        <strong>Unmatched items</strong>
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
            Show more
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}
