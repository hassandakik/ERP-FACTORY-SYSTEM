import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { useEffect, useState } from "react";
import { useCompany } from "@/contexts/CompanyContext";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useQuery } from "@tanstack/react-query";
import { Coins, Loader2, Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { bonusText } from "@/i18n/factoryProductionBonusCheckoutTranslations";
import { isBonusCategoryDate } from "@shared/productionTargetBonusCategoryRates";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import {
  categoryRatesApi as api,
  categoryRatesEndpoint as endpoint,
  type CategoryResponse,
} from "./productionBonusCategoryRatesApi";
import { CategoryRateHistory, useCategoryRateHistory } from "./ProductionBonusCategoryRateHistory";
import { CategoryRateEditorDialog, useCategoryRateEditor } from "./ProductionBonusCategoryRateEditor";

/** Only mounted inside the admin/owner Production Bonuses view. This configures
 * future category bonus rules; it does not modify existing reviewed payments.
 */
export function ProductionBonusCategoryRatesPanel({ initialDate }: { initialDate: string }) {
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?.id;
  const recordChanges = useExistingRecordChangeAccess();
  const { language } = useApplicationLanguage();
  const [asOf, setAsOf] = useState(initialDate);
  useEffect(() => setAsOf(initialDate), [initialDate]);

  const { data, isLoading, error } = useQuery<CategoryResponse>({
    queryKey: [endpoint, asOf, companyId],
    enabled: !!companyId && isBonusCategoryDate(asOf),
    queryFn: () => api("GET", endpoint + "?" + new URLSearchParams({ asOf })),
  });
  const historyState = useCategoryRateHistory(companyId, asOf);
  const editor = useCategoryRateEditor({ recordChanges, language });
  const { openEditor } = editor;

  return (
    <details className="rounded-lg border bg-muted/10" data-testid="production-bonus-category-rates">
      <summary className="cursor-pointer px-4 py-3 text-sm font-medium">
        <Coins className="me-2 inline h-4 w-4" /> Category rates — Bags, Toys, Shoes and more
      </summary>
      <div className="space-y-3 border-t px-4 py-4">
        <p className="text-xs text-muted-foreground">{bonusText("categoryLatestHint", language)}</p>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <label className="space-y-1 text-xs text-muted-foreground">
            Rates on date
            <Input
              aria-label="Category bonus rates as of"
              type="date"
              value={asOf}
              onChange={(event) => setAsOf(event.target.value)}
              className="w-full sm:w-[165px]"
            />
          </label>
          {recordChanges.allowed && (
            <Button type="button" size="sm" variant="outline" onClick={() => openEditor()}>
              <Plus className="me-1.5 h-4 w-4" /> Add category rate
            </Button>
          )}
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {(error as Error).message}
            <ErrorHelpButton />
          </p>
        )}
        {!isBonusCategoryDate(asOf) && (
          <p role="alert" className="text-sm text-destructive">
            Choose a valid date.
            <ErrorHelpButton />
          </p>
        )}
        <div className="overflow-x-auto rounded-md border">
          <MobileCardsTable className="w-full text-sm">
            <thead className="bg-muted/40 text-start">
              <tr>
                <th className="px-3 py-2">Category</th>
                <th className="px-3 py-2">Rate / extra bale</th>
                <th className="px-3 py-2">Version date</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2 text-end">Edit</th>
              </tr>
            </thead>
            <tbody>
              {isLoading && (
                <tr>
                  <td colSpan={5} className="px-3 py-4 text-center text-muted-foreground">
                    <Loader2 className="me-1.5 inline h-4 w-4 animate-spin" /> Loading category rates…
                  </td>
                </tr>
              )}
              {data?.categories.map((item) => (
                <tr className="border-t" key={item.categoryKey}>
                  <td className="px-3 py-2 font-medium">{item.categoryLabel}</td>
                  <td className="px-3 py-2 tabular-nums">
                    {item.effective ? "$" + item.effective.ratePerExtraBale : "Not set"}
                  </td>
                  <td className="px-3 py-2 tabular-nums">{item.effective?.effectiveFrom ?? "—"}</td>
                  <td className="px-3 py-2">
                    {!item.effective ? "Unconfigured" : item.effective.enabled ? "Enabled" : "Disabled"}
                  </td>
                  <td className="px-3 py-2 text-end">
                    {recordChanges.allowed && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label={"Edit rate for " + item.categoryLabel}
                        onClick={() => openEditor(item.categoryLabel, item.effective)}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
              {!isLoading && data && data.categories.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-3 py-4 text-center text-muted-foreground">
                    No production categories yet. Add categories under Production Targets first.
                  </td>
                </tr>
              )}
            </tbody>
          </MobileCardsTable>
        </div>
        {data && <CategoryRateHistory state={historyState} />}
        <CategoryRateEditorDialog editor={editor} data={data} language={language} />
      </div>
    </details>
  );
}
