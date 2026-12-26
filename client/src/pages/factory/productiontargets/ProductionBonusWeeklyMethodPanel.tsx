import { ErrorText } from "@/components/error-help/ErrorText";
import { WeeklyBonusMethodDialog, type WeeklyBonusMethodValues } from "./WeeklyBonusMethodDialog";
import { useEffect, useState } from "react";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CalendarDays, Loader2, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { factoryApiRequest } from "@/lib/factoryApi";
import { queryClient } from "@/lib/queryClient";
import {
  mondayOfProductionBonusWeek,
  parseTypedProductionBonusDate,
  type ProductionBonusMethod,
} from "@shared/productionTargetBonusWeeklyMethod";
import { isBonusCategoryDate } from "@shared/productionTargetBonusCategoryRates";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, factoryProductionText } from "@/i18n/catalog/factory-production";
import { saveErrorToast } from "@/lib/saveErrorToast";

interface MethodVersion {
  id: number | null;
  method: ProductionBonusMethod;
  flatBonusUsd: string;
  effectiveWeek: string | null;
  note?: string | null;
  createdAt?: string;
  createdBy?: string;
}
interface SettingsResponse {
  currency: "USD";
  weekStart: string;
  effective: MethodVersion;
  history: MethodVersion[];
  historyTruncated: boolean;
  configuredForPayments: false;
}
const endpoint = "/api/factory/production-target-bonuses/weekly-method";
async function api<T>(method: "GET" | "POST", url: string, body?: unknown): Promise<T> {
  const response = await factoryApiRequest(method, url, body);
  return response.json() as Promise<T>;
}

/** Phase 12 method selection is settings-only; no weekly payment is enabled here. */
export function ProductionBonusWeeklyMethodPanel({ initialDate }: { initialDate: string }) {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  const { toast } = useToast();
  const recordChanges = useExistingRecordChangeAccess();
  const [asOf, setAsOf] = useState(initialDate);
  const [editing, setEditing] = useState(false);
  const [requestKey, setRequestKey] = useState("");
  useEffect(() => setAsOf(initialDate), [initialDate]);

  const { data, isLoading, error } = useQuery<SettingsResponse>({
    queryKey: [endpoint, asOf],
    enabled: isBonusCategoryDate(asOf),
    queryFn: () => api("GET", endpoint + "?" + new URLSearchParams({ asOf }).toString()),
  });

  const startValues = (): WeeklyBonusMethodValues => ({
    method: data?.effective.method ?? "per_extra_bale",
    flatBonusUsd: data?.effective.method === "weekly_flat" ? data.effective.flatBonusUsd || "" : "0.00",
    effectiveWeek: mondayOfProductionBonusWeek(asOf) ?? "",
    note: "",
  });
  function openEditor() {
    setRequestKey(crypto.randomUUID());
    setEditing(true);
  }
  const save = useMutation({
    mutationFn: ({ effectiveWeek, method, flatBonusUsd, note }: WeeklyBonusMethodValues) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return api("POST", endpoint, {
        effectiveWeek: mondayOfProductionBonusWeek(parseTypedProductionBonusDate(effectiveWeek)),
        method,
        flatBonusUsd: method === "per_extra_bale" ? "0.00" : flatBonusUsd,
        note,
        requestKey,
      });
    },
    onSuccess: () => {
      setEditing(false);
      toast({
        title: t("factory-production.weeklyBonusMethodSaved"),
        description: t("factory-production.newEffectiveWeekVersion"),
      });
      void queryClient.invalidateQueries({ queryKey: [endpoint] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/production-target-bonuses/weekly-preview"] });
    },
    onError: saveErrorToast(toast, { title: t("factory-production.weeklyMethodNotSaved") }),
  });
  const resolveClassNameFlexWrap = () =>
    data && (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-background p-3">
        <div>
          <p className="text-xs text-muted-foreground">
            {tNode("factory-production.configuredMethodForWeek", { weekStart: data.weekStart })}
          </p>
          <p className="font-semibold">
            {data.effective.method === "weekly_flat"
              ? t("factory-production.weeklyFlatBonus")
              : t("factory-production.perExtraBaleExisting")}
          </p>
          <p className="text-sm text-muted-foreground">
            {data.effective.method === "weekly_flat"
              ? factoryProductionText("factory-production.perEligibleWorkerWeek", {
                  amount: data.effective.flatBonusUsd,
                })
              : t("factory-production.existingPerExtraBale")}
          </p>
        </div>
        <span className="rounded-full border px-2 py-1 text-xs text-muted-foreground">
          {t("factory-production.settingsOnlyNoVoucher")}
        </span>
      </div>
    );
  return (
    <details className="rounded-lg border bg-muted/10" data-testid="production-bonus-weekly-method">
      <summary className="cursor-pointer px-4 py-3 text-sm font-medium">
        <CalendarDays className="me-2 inline h-4 w-4" /> {t("factory-production.weeklyBonusMethodPer")}
      </summary>
      <div className="space-y-3 border-t px-4 py-4">
        <p className="text-xs text-muted-foreground">{t("factory-production.chooseHowFutureProduction")}</p>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <label className="space-y-1 text-xs text-muted-foreground">
            {t("factory-production.viewSettingsOnDate")}
            <Input
              aria-label={t("factory-production.weeklyBonusSettingsAs")}
              type="date"
              value={asOf}
              onChange={(event) => setAsOf(event.target.value)}
              className="w-full sm:w-[165px]"
            />
          </label>
          {recordChanges.allowed && (
            <Button type="button" size="sm" variant="outline" onClick={openEditor} disabled={!data}>
              <Pencil className="me-1.5 h-4 w-4" /> {t("factory-production.setMethodFlatFee")}
            </Button>
          )}
        </div>
        {!isBonusCategoryDate(asOf) && (
          <ErrorText role="alert" className="text-sm text-destructive">
            {t("factory-production.chooseAValidDate")}
          </ErrorText>
        )}
        {error && (
          <ErrorText role="alert" className="text-sm text-destructive">
            {(error as Error).message}
          </ErrorText>
        )}
        {isLoading && (
          <p className="text-sm text-muted-foreground">
            <Loader2 className="me-2 inline h-4 w-4 animate-spin" /> {t("factory-production.loading")}
          </p>
        )}
        {resolveClassNameFlexWrap()}
        {data && data.history.length > 0 && (
          <details className="text-xs">
            <summary className="cursor-pointer text-muted-foreground">
              {tNode("factory-production.savedMethodHistory", {
                count: data.history.length,
                value: data.historyTruncated ? "+" : "",
              })}
            </summary>
            <div className="mt-2 max-h-48 space-y-1 overflow-y-auto">
              {data.history.map((version) => (
                <div key={version.id} className="flex flex-wrap justify-between gap-3 border-b py-1">
                  <span>
                    {tNode("factory-production.weekOf", {
                      effectiveWeek: version.effectiveWeek,
                      value:
                        version.method === "weekly_flat"
                          ? t("factory-production.weeklyFlat")
                          : t("factory-production.perExtraBale"),
                    })}
                  </span>
                  <span className="tabular-nums">
                    {version.method === "weekly_flat"
                      ? "$" + version.flatBonusUsd
                      : t("factory-production.existingRates")}
                  </span>
                </div>
              ))}
            </div>
          </details>
        )}
        <WeeklyBonusMethodDialog
          open={editing}
          onClose={() => setEditing(false)}
          startValues={startValues}
          onSave={(values) => save.mutateAsync(values)}
        />
      </div>
    </details>
  );
}
