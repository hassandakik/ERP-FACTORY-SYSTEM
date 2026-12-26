import { useSaveAction } from "@/hooks/use-save-action";
import type { DataTableColumn } from "@/components/ui/data-table";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { Loader2, Plus, Trash2, TrendingUp } from "lucide-react";
import { DataTable } from "@/components/ui/data-table";

import { authenticatedUserQueryOptions } from "@/contracts/sessionQueryContracts";
import { canEditExchangeRates } from "@/lib/exchangeRateEditors";
import { confirmAction } from "@/components/ConfirmHost";
import { API } from "@/lib/api/endpoints";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsPreferencesCatalog, settingsPreferencesText } from "@/i18n/catalog/settings-preferences";

type FxRatesRow = {
  id: number;
  currencyCode: string;
  rateToUsd: string;
  effectiveDate: string;
};

/** A saved or removed rate can post or replace wallet revaluation journals. */
function invalidateFxRateDependents() {
  void queryClient.invalidateQueries({ queryKey: ["/api/factory/fx-rates"] });
  void queryClient.invalidateQueries({ queryKey: ["/api/factory/suppliers/with-balances"] });
  void queryClient.invalidateQueries({ queryKey: ["/api/factory/net-position"] });
  void queryClient.invalidateQueries({ queryKey: ["/api/factory/fx-agent-wallets"] });
  void queryClient.invalidateQueries({
    predicate: ({ queryKey }) => {
      const path = queryKey[0];
      return (
        typeof path === "string" &&
        (path.startsWith("/api/accounts") ||
          path.startsWith("/api/factory/accounts") ||
          path.startsWith(API.vouchers.root.path) ||
          path.startsWith("/api/factory/vouchers") ||
          path.startsWith(API.daybook.root.path) ||
          path.startsWith(API.factory.daybook.path))
      );
    },
  });
}

const CURRENCY_TO_LAST_UPDATED_COLUMNS: DataTableColumn<FxRatesRow>[] = [
  {
    id: "currency",
    get header() {
      return settingsPreferencesText("settings-preferences.currency");
    },
    className: "font-mono font-semibold",
    cell: (r) => r.currencyCode,
  },
  {
    id: "rateToUsd",
    get header() {
      return settingsPreferencesText("settings-preferences.rateToUsd");
    },
    className: "font-mono",
    cell: (r) => parseFloat(r.rateToUsd).toFixed(4),
  },
  {
    id: "lastUpdated",
    get header() {
      return settingsPreferencesText("settings-preferences.lastUpdated");
    },
    className: "text-muted-foreground text-sm",
    cell: (r) => r.effectiveDate,
  },
];

export function FxRatesCard() {
  const { t } = useModuleTranslation(settingsPreferencesCatalog);
  const { toast } = useToast();
  const [newCurrency, setNewCurrency] = useState("");
  const [newRate, setNewRate] = useState("");
  // Saving or removing a rate is Admin/Owner/Developer only (enforced by the server).
  const { data: currentUser } = useQuery(authenticatedUserQueryOptions());
  const canEdit = canEditExchangeRates(currentUser?.role);

  const {
    data: rates = [],
    isLoading,
    isError,
    refetch,
  } = useQuery<{ id: number; currencyCode: string; rateToUsd: string; effectiveDate: string }[]>({
    queryKey: ["/api/factory/fx-rates"],
  });

  const saveMutation = useSaveAction({
    mutationFn: async ({ currencyCode, rateToUsd }: { currencyCode: string; rateToUsd: string }) => {
      const res = await apiRequest("POST", "/api/factory/fx-rates", { currencyCode, rateToUsd });
      return res.json();
    },
    success: t("settings-preferences.rateSaved"),
    onSaved: () => {
      invalidateFxRateDependents();
      setNewCurrency("");
      setNewRate("");
    },
    errorTitle: t("settings-preferences.failedToSaveRate"),
  });

  // Records today's external market rate (server-fetched, audited). Lookups only
  // suggest a fetched rate; it is used as a confirmed rate once it is saved here.
  const saveFetchedMutation = useSaveAction({
    mutationFn: async (currencyCode: string) => {
      const res = await apiRequest("POST", "/api/factory/fx-rates/fetched", { currencyCode });
      return res.json() as Promise<{ created: boolean }>;
    },
    invalidate: [["/api/factory/fx-rates"]],
    success: (data) =>
      data.created ? t("settings-preferences.marketRateSaved") : t("settings-preferences.aMarketRateIs"),
    errorTitle: t("settings-preferences.failedToSaveMarket"),
  });

  const deleteMutation = useSaveAction({
    mutationFn: async (rateId: number) => {
      const res = await apiRequest("DELETE", `/api/factory/fx-rates/row/${rateId}`);
      return res.json() as Promise<{ id: number; archived: boolean }>;
    },
    success: (data) => ({
      title: t("settings-preferences.rateRemovedFromSettings"),
      description: data.archived
        ? t("settings-preferences.thisRateWasUsed")
        : t("settings-preferences.unusedRateDeleted"),
    }),
    onSaved: () => {
      invalidateFxRateDependents();
    },
    errorTitle: t("settings-preferences.failedToRemoveRate"),
  });

  const handleAdd = () => {
    const cc = newCurrency.trim().toUpperCase();
    const rate = parseFloat(newRate);
    if (!cc || cc.length < 2 || cc.length > 6)
      return toast({ title: t("settings-preferences.enterAValidCurrency"), variant: "destructive" });
    if (isNaN(rate) || rate <= 0)
      return toast({ title: t("settings-preferences.enterAPositiveRate"), variant: "destructive" });
    saveMutation.mutate({ currencyCode: cc, rateToUsd: newRate });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <TrendingUp className="h-5 w-5 text-muted-foreground" />
          {t("settings-preferences.fxRates")}
        </CardTitle>
        <CardDescription>{t("settings-preferences.setTheExchangeRates")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading ? (
          <LoadingState />
        ) : isError && rates.length === 0 ? (
          <ErrorState onAction={() => void refetch()} actionLabel={t("settings-preferences.tryAgain")} />
        ) : rates.length === 0 ? (
          <EmptyState title={t("settings-preferences.noRatesConfiguredYet")} />
        ) : (
          <DataTable
            columns={[
              ...CURRENCY_TO_LAST_UPDATED_COLUMNS,
              {
                id: "actions",
                header: "",
                label: t("settings-preferences.actions"),
                phone: "actions",
                cell: (r) => {
                  return (
                    canEdit && (
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={voidAsync(async () => {
                          const confirmed = await confirmAction({
                            title: t("settings-preferences.removeThisExchangeRate"),
                            details: [
                              { label: t("settings-preferences.currency"), value: r.currencyCode },
                              { label: t("settings-preferences.rateToUsd"), value: parseFloat(r.rateToUsd).toFixed(4) },
                              { label: t("settings-preferences.effectiveDate"), value: r.effectiveDate },
                            ],
                            description: t("settings-preferences.historicalDocumentRatesWill"),
                            confirmText: t("settings-preferences.remove"),
                            tone: "destructive",
                          });
                          if (confirmed) deleteMutation.mutate(r.id);
                        })}
                        disabled={deleteMutation.isPending}
                        aria-label={t("settings-preferences.removeRateDated", {
                          currencyCode: String(r.currencyCode),
                          effectiveDate: String(r.effectiveDate),
                        })}
                        data-testid={`button-delete-fxrate-${r.id}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )
                  );
                },
              },
            ]}
            rows={rates}
            rowKey={(r) => r.id}
            rowProps={(r) => ({ "data-testid": `row-fxrate-${r.id}` })}
          />
        )}
        {canEdit && (
          <div className="flex items-center gap-2 flex-wrap">
            <Input
              placeholder={t("settings-preferences.currencyEGEur")}
              value={newCurrency}
              onChange={(e) => setNewCurrency(e.target.value.toUpperCase())}
              className="w-36"
              data-testid="input-fxrate-currency"
            />
            <NumericInput
              placeholder={t("settings-preferences.rateToUsdE")}
              value={newRate}
              onChange={(e) => setNewRate(e.target.value)}
              className="w-48"
              step="0.0001"
              min="0"
              data-testid="input-fxrate-rate"
            />
            <Button onClick={handleAdd} disabled={saveMutation.isPending} data-testid="button-add-fxrate">
              {saveMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin me-2" />
              ) : (
                <Plus className="h-4 w-4 me-2" />
              )}
              {t("settings-preferences.addUpdateRate")}
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                const cc = newCurrency.trim().toUpperCase();
                if (!/^[A-Z]{3}$/.test(cc))
                  return toast({ title: t("settings-preferences.enterAValidCurrency"), variant: "destructive" });
                saveFetchedMutation.mutate(cc);
              }}
              disabled={saveFetchedMutation.isPending}
              data-testid="button-save-fetched-fxrate"
            >
              {saveFetchedMutation.isPending && <Loader2 className="h-4 w-4 animate-spin me-2" />}
              {t("settings-preferences.saveTodaySMarket")}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
