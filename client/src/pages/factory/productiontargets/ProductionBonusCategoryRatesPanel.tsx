import { ErrorText } from "@/components/error-help/ErrorText";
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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";
import { formatUsd } from "@/lib/format";

/** Only mounted inside the admin/owner Production Bonuses view. This configures
 * future category bonus rules; it does not modify existing reviewed payments.
 */
export function ProductionBonusCategoryRatesPanel({ initialDate }: { initialDate: string }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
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
        <Coins className="me-2 inline h-4 w-4" /> {t("factory-production.categoryRatesBagsToys")}
      </summary>
      <div className="space-y-3 border-t px-4 py-4">
        <p className="text-xs text-muted-foreground">{bonusText("categoryLatestHint", language)}</p>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <label className="space-y-1 text-xs text-muted-foreground">
            {t("factory-production.ratesOnDate")}
            <Input
              aria-label={t("factory-production.categoryBonusRatesAs")}
              type="date"
              value={asOf}
              onChange={(event) => setAsOf(event.target.value)}
              className="w-full sm:w-[165px]"
            />
          </label>
          {recordChanges.allowed && (
            <Button type="button" size="sm" variant="outline" onClick={() => openEditor()}>
              <Plus className="me-1.5 h-4 w-4" /> {t("factory-production.addCategoryRate")}
            </Button>
          )}
        </div>
        {error && (
          <ErrorText role="alert" className="text-sm text-destructive">
            {(error as Error).message}
          </ErrorText>
        )}
        {!isBonusCategoryDate(asOf) && (
          <ErrorText role="alert" className="text-sm text-destructive">
            {t("factory-production.chooseAValidDate")}
          </ErrorText>
        )}
        <div className="overflow-x-auto rounded-md border">
          <MobileCardsTable className="w-full text-sm">
            <CategorySection />
            <tbody>
              {isLoading && (
                <tr>
                  <td colSpan={5} className="px-3 py-4 text-center text-muted-foreground">
                    <Loader2 className="me-1.5 inline h-4 w-4 animate-spin" />{" "}
                    {t("factory-production.loadingCategoryRates")}
                  </td>
                </tr>
              )}
              {data?.categories.map((item) => (
                <tr className="border-t" key={item.categoryKey}>
                  <td className="px-3 py-2 font-medium">{item.categoryLabel}</td>
                  <td className="px-3 py-2 tabular-nums">
                    {item.effective ? formatUsd(item.effective.ratePerExtraBale, 2, 4) : t("factory-production.notSet")}
                  </td>
                  <td className="px-3 py-2 tabular-nums">{item.effective?.effectiveFrom ?? "—"}</td>
                  <td className="px-3 py-2">
                    {!item.effective
                      ? t("factory-production.unconfigured")
                      : item.effective.enabled
                        ? t("factory-production.enabled")
                        : t("factory-production.disabled")}
                  </td>
                  <td className="px-3 py-2 text-end">
                    {recordChanges.allowed && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label={t("factory-production.editRateFor", { categoryLabel: String(item.categoryLabel) })}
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
                    {t("factory-production.noProductionCategoriesYet")}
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

function CategorySection() {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <thead className="bg-muted text-start">
      <tr>
        <th className="px-3 py-2">{t("factory-production.category")}</th>
        <th className="px-3 py-2">{t("factory-production.rateExtraBale")}</th>
        <th className="px-3 py-2">{t("factory-production.versionDate")}</th>
        <th className="px-3 py-2">{t("factory-production.status")}</th>
        <th className="px-3 py-2 text-end">{t("factory-production.edit")}</th>
      </tr>
    </thead>
  );
}
