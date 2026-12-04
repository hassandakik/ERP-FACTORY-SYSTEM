// Extracted from ./LocationWhatsappScheduleDialogView.tsx
import { releaseDebtEnglish } from "@/i18n/finalCloseoutTranslations";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { type LookupRow } from "./scheduleStatus";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { UseQueryResult } from "@tanstack/react-query";

export function LocationWhatsappStockFilters({
  stockGroupId,
  setStockGroupId,
  stockGroupsQuery,
  categoryId,
  setCategoryId,
  categoriesQuery,
}: {
  stockGroupId: string;
  setStockGroupId: Dispatch<SetStateAction<string>>;
  stockGroupsQuery: UseQueryResult<LookupRow[], Error>;
  categoryId: string;
  setCategoryId: Dispatch<SetStateAction<string>>;
  categoriesQuery: UseQueryResult<LookupRow[], Error>;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-2">
        <Label>{releaseDebtEnglish("Stock group filter")}</Label>
        <Select value={stockGroupId} onValueChange={setStockGroupId}>
          <SelectTrigger
            aria-label={releaseDebtEnglish("Stock group filter")}
            data-testid="select-location-stock-group-filter"
          >
            <SelectValue placeholder={releaseDebtEnglish("All stock groups")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{releaseDebtEnglish("All stock groups")}</SelectItem>
            {(stockGroupsQuery.data ?? [])
              .filter((row) => row.active !== false)
              .map((row) => (
                <SelectItem key={row.id} value={String(row.id)}>
                  {row.name}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-2">
        <Label>{releaseDebtEnglish("Category filter")}</Label>
        <Select value={categoryId} onValueChange={setCategoryId}>
          <SelectTrigger
            aria-label={releaseDebtEnglish("Category filter")}
            data-testid="select-location-stock-category-filter"
          >
            <SelectValue placeholder={releaseDebtEnglish("All categories")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{releaseDebtEnglish("All categories")}</SelectItem>
            {(categoriesQuery.data ?? [])
              .filter((row) => row.active !== false)
              .map((row) => (
                <SelectItem key={row.id} value={String(row.id)}>
                  {row.name}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
