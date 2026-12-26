import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Plus, Minus, Equal, AlertCircle } from "lucide-react";
import { CustomNetPositionView } from "./components/DetailsCustomNetPositionView";
import { FxHistoryDialog } from "@/components/netposition/FxHistoryDialog";
import { CollapsibleSection } from "./FactoryNetPositionDetailsCollapsibleSection";
import { useFactoryNetPositionDetailsState } from "./useFactoryNetPositionDetailsState";
import { FactoryNetPositionDetailsContent } from "./FactoryNetPositionDetailsContent";
import { RefSacNetPositionDisclosureCard } from "./RefSacNetPositionDisclosureCard";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryBooksCatalog, factoryBooksText } from "@/i18n/catalog/factory-books";

type DetailsState = ReturnType<typeof useFactoryNetPositionDetailsState>;
type NetPositionData = NonNullable<DetailsState["data"]>;

export default function FactoryNetPositionDetails() {
  const { t } = useModuleTranslation(factoryBooksCatalog);
  const {
    formatAmount,
    accountOrder,
    displayLayout,
    orderActions,
    asOf,
    setAsOf,
    setFxHistorySide,
    fxHistorySide,
    queryClient,
    isToday,
    isLoading,
    error,
    refetch,
    data,
    isFetching,
    displayAsOf,
    companyToday,
  } = useFactoryNetPositionDetailsState();

  if (isLoading) {
    return (
      <div className="p-6 space-y-4">
        <Skeleton className="h-8 w-64" />
        {[1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-16 w-full" />
        ))}
      </div>
    );
  }

  if (error) {
    return <NetPositionErrorCard error={error} refetch={refetch} asOf={asOf} setAsOf={setAsOf} />;
  }

  const renderButton = () => (
    <div className="col-span-full flex items-center justify-end gap-2 flex-wrap">
      {accountOrder.arranging && (
        <span className="text-xs text-muted-foreground">{t("factory-books.dragGroupsAccountsOr")}</span>
      )}
      <Button
        size="sm"
        variant={accountOrder.arranging ? "default" : "outline"}
        disabled={accountOrder.isSaving}
        onClick={() => accountOrder.setArranging(!accountOrder.arranging)}
        data-testid="button-arrange-factory-net-position"
      >
        {accountOrder.arranging ? t("factory-books.finishArranging") : t("factory-books.arrangeGroupsAccounts")}
      </Button>
    </div>
  );
  return (
    <div className="p-4 md:p-6 space-y-4 w-full">
      <FactoryNetPositionDetailsContent
        companyToday={companyToday}
        displayAsOf={displayAsOf}
        isFetching={isFetching}
        isToday={isToday}
        queryClient={queryClient}
        refetch={refetch}
        setAsOf={setAsOf}
      />

      {data && (
        <div className="flex justify-end">
          <Button size="sm" variant="outline" onClick={() => setFxHistorySide("gain")}>
            {t("factory-books.fxGainLoss")}
          </Button>
        </div>
      )}

      {data?.historyCompleteness === "partial" && <HistoryCompletenessWarning historyWarnings={data.historyWarnings} />}
      <div className="text-xs text-muted-foreground -mt-2" data-testid="text-inventory-valuation-mode">
        {t("factory-books.stockInHandValued")}
      </div>

      <RefSacNetPositionDisclosureCard stock={data?.refSacStock} />

      <Card data-testid="card-formula">
        <NetPositionFormulaCard data={data} formatAmount={formatAmount} />
      </Card>
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
        {accountOrder.canArrange && renderButton()}
        <CollapsibleSection
          id="assets"
          onFxClick={setFxHistorySide}
          title={t("factory-books.whatWeHave")}
          subtitle={t("factory-books.assetAccounts", { count: String(data?.forUs.accounts?.length || 0) })}
          accentColor="text-success-soft-foreground"
          icon={<Plus className="h-5 w-5" />}
          total={data?.forUsTotal || 0}
          totalLabel={factoryBooksText("factory-books.totalAssets")}
          totalColor="text-success-soft-foreground"
          accounts={data?.forUs.accounts || []}
          amountColor="text-success-soft-foreground"
          formatAmount={formatAmount}
          displayLayout={displayLayout}
          orderActions={orderActions}
        />
        <CollapsibleSection
          id="liabilities"
          onFxClick={setFxHistorySide}
          title={t("factory-books.whatWeOwe")}
          subtitle={t("factory-books.liabilityAccounts", { count: String(data?.onUs.accounts?.length || 0) })}
          accentColor="text-destructive-soft-foreground"
          icon={<Minus className="h-5 w-5" />}
          total={data?.onUsTotal || 0}
          totalLabel={factoryBooksText("factory-books.totalLiabilities")}
          totalColor="text-destructive-soft-foreground"
          accounts={data?.onUs.accounts || []}
          amountColor="text-destructive-soft-foreground"
          formatAmount={formatAmount}
          displayLayout={displayLayout}
          orderActions={orderActions}
        />
      </div>

      {fxHistorySide && data && (
        <FxHistoryDialog
          open={true}
          onOpenChange={(open) => {
            if (!open) setFxHistorySide(null);
          }}
          gain={data.forUs.accounts.find((a) => a.code === "FX_UNREALIZED_GAIN")}
          loss={data.onUs.accounts.find((a) => a.code === "FX_UNREALIZED_LOSS")}
          historical={displayAsOf !== companyToday}
          scope="factory"
          companyId={data.companyId}
          asOf={displayAsOf}
        />
      )}
      {data && (
        <CustomNetPositionView
          key={data.companyId ?? "no-company"}
          data={data}
          formatAmount={formatAmount}
          asOf={displayAsOf}
          onFxClick={setFxHistorySide}
        />
      )}
    </div>
  );
}

function NetPositionFormulaCard({ data, formatAmount }: Pick<DetailsState, "data" | "formatAmount">) {
  const { t } = useModuleTranslation(factoryBooksCatalog);
  const net = data?.netPosition ?? 0;
  const isPositive = net >= 0;
  return (
    <CardContent className="pt-5">
      <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 flex-wrap">
        <div className="flex items-center gap-2 bg-success-soft px-4 py-2.5 rounded-md">
          <span className="text-sm font-medium text-success-soft-foreground">{t("factory-books.whatWeHave")}</span>
          <span className="shrink-0 whitespace-nowrap font-bold font-mono text-success-soft-foreground">
            {formatAmount(data?.forUsTotal || 0)}
          </span>
        </div>
        <Minus className="h-4 w-4 text-muted-foreground shrink-0" />
        <div className="flex items-center gap-2 bg-destructive-soft px-4 py-2.5 rounded-md">
          <span className="text-sm font-medium text-destructive-soft-foreground">{t("factory-books.whatWeOwe")}</span>
          <span className="shrink-0 whitespace-nowrap font-bold font-mono text-destructive-soft-foreground">
            {formatAmount(data?.onUsTotal || 0)}
          </span>
        </div>
        <Equal className="h-4 w-4 text-muted-foreground shrink-0" />
        <div
          className={`flex items-center gap-2 px-4 py-2.5 rounded-md ${isPositive ? "bg-success-soft" : "bg-destructive-soft"}`}
        >
          <span
            className={`text-sm font-medium ${isPositive ? "text-success-soft-foreground" : "text-destructive-soft-foreground"}`}
          >
            {t("factory-books.netPosition")}
          </span>
          <span
            className={`shrink-0 whitespace-nowrap font-bold font-mono ${isPositive ? "text-success-soft-foreground" : "text-destructive-soft-foreground"}`}
          >
            {formatAmount(net)}
          </span>
        </div>
        <Badge variant={isPositive ? "default" : "destructive"} className="ms-auto sm:ms-2">
          {data?.netPositionLabel || t("factory-books.netPosition")}
        </Badge>
      </div>
    </CardContent>
  );
}

function HistoryCompletenessWarning({ historyWarnings }: { historyWarnings: NetPositionData["historyWarnings"] }) {
  const { t, tNode } = useModuleTranslation(factoryBooksCatalog);
  return (
    <div role="status" className="text-sm text-warning-soft-foreground" data-testid="historical-data-warning">
      <p>{historyWarnings?.[0] || t("factory-books.historicalReconstructionIsInco")}</p>
      {!!historyWarnings?.slice(1).length && (
        <details className="mt-1">
          <summary className="cursor-pointer">
            {tNode("factory-books.historicalDataLimitations", { value: historyWarnings.length - 1 })}
          </summary>
          <ul className="list-disc ps-5 mt-1 space-y-1">
            {historyWarnings.slice(1).map((warning, index) => (
              <li key={index}>{warning}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function NetPositionErrorCard({
  error,
  refetch,
  asOf,
  setAsOf,
}: Pick<DetailsState, "refetch" | "asOf" | "setAsOf"> & { error: NonNullable<DetailsState["error"]> }) {
  const { t } = useModuleTranslation(factoryBooksCatalog);
  const isEndpointBusy = "code" in error && error.code === "ENDPOINT_BUSY";
  const friendlyMessage = isEndpointBusy
    ? factoryBooksText("factory-books.theReportIsAlreadyBeing")
    : (() => {
        try {
          const parsed = JSON.parse((error as Error).message);
          return parsed?.message ?? (error as Error).message;
        } catch {
          return (error as Error).message;
        }
      })();

  return (
    <div className="p-6">
      <Card className="border-destructive">
        <CardContent className="pt-6">
          <div className="flex items-center gap-2 text-destructive">
            <AlertCircle className="h-5 w-5" />
            <span>{friendlyMessage}</span>
          </div>
          {!isEndpointBusy && (
            <button className="mt-3 text-sm underline text-muted-foreground" onClick={voidAsync(() => refetch())}>
              {t("factory-books.tryAgain")}
            </button>
          )}
          {asOf && (
            <button
              className="mt-3 ms-4 text-sm underline text-muted-foreground"
              onClick={() => setAsOf("")}
              data-testid="button-error-back-today"
            >
              {t("factory-books.backToToday")}
            </button>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
