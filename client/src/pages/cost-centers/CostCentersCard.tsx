// Extracted from ./CostCenters.tsx
import { Button } from "@/components/ui/button";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { useCostCentersState } from "./useCostCentersState";
import { costCentersText, costCentersCatalog } from "@/i18n/catalog/cost-centers";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";

export function CostCentersCard({
  activity,
  activityFrom,
  activityOffset,
  activityTo,
  balance,
  isFactory,
  loadingActivity,
  loadingBalance,
  navigate,
  selected,
  setActivityFrom,
  setActivityOffset,
  setActivityTo,
}: Pick<
  ReturnType<typeof useCostCentersState>,
  | "activity"
  | "activityFrom"
  | "activityOffset"
  | "activityTo"
  | "balance"
  | "isFactory"
  | "loadingActivity"
  | "loadingBalance"
  | "navigate"
  | "selected"
  | "setActivityFrom"
  | "setActivityOffset"
  | "setActivityTo"
>) {
  const { t, tNode } = useModuleTranslation(costCentersCatalog);
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{t("cost-centers.centerActivity")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {!selected && <p className="text-sm text-muted-foreground">{t("cost-centers.selectACostCenter")}</p>}
        {selected && (
          <>
            <div>
              <div className="font-semibold">{selected.name}</div>
              <div className="text-sm text-muted-foreground">
                {selected.code} · {selected.active ? t("cost-centers.active") : t("cost-centers.archived")}
              </div>
              {selected.description && <p className="text-sm mt-1">{selected.description}</p>}
            </div>
            <TreatmentTotals balance={balance} />
            {loadingBalance && <p className="text-xs text-muted-foreground">{t("cost-centers.loadingTotals")}</p>}
            {loadingActivity && <p className="text-xs text-muted-foreground">{t("cost-centers.loadingActivity")}</p>}
            <div className="flex flex-wrap gap-2 items-center">
              <ReportPeriodFilter
                scopeKey={String(selected.id)}
                value={{
                  fromDate: activityFrom,
                  toDate: activityTo,
                  preset: activityFrom || activityTo ? "custom" : "all_time",
                }}
                onChange={(v) => {
                  setActivityFrom(v.fromDate);
                  setActivityTo(v.toDate);
                  setActivityOffset(0);
                }}
                data-testid="cost-center-activity-period"
              />
            </div>
            <div className="space-y-1">
              {(activity?.activity || []).map((row) => (
                <div key={row.id} className="border-b py-2 flex items-start justify-between gap-2 text-sm">
                  <div>
                    {row.voucherId ? (
                      <button
                        type="button"
                        className="font-medium text-primary hover:underline text-start"
                        onClick={() =>
                          navigate((isFactory ? "/factory/voucher-detail/" : "/voucher-detail/") + row.voucherId)
                        }
                      >
                        {row.voucherNumber ||
                          costCentersText("cost-centers.voucherVoucherid", { voucherId: row.voucherId })}
                      </button>
                    ) : row.factoryDaybookEntryId && isFactory ? (
                      <button
                        className="font-medium text-primary hover:underline text-start"
                        type="button"
                        onClick={() => navigate("/factory/daybook?entryId=" + row.factoryDaybookEntryId)}
                      >
                        {row.factoryTxType || t("cost-centers.factoryDaybookEntry")} #{row.factoryDaybookEntryId}
                      </button>
                    ) : (
                      <p className="font-medium">
                        {row.factoryTxType || costCentersText("cost-centers.entryId", { id: row.id })}
                      </p>
                    )}
                    <p className="text-xs text-muted-foreground">
                      {row.sourceDate ? String(row.sourceDate).slice(0, 10) : t("cost-centers.dateUnavailable")} ·{" "}
                      {row.costTreatment} ·{" "}
                      {row.allocationOrigin === "AUTO" ? t("cost-centers.automatic") : t("cost-centers.manual")}
                    </p>
                    {row.voucherEntryId && (
                      <p className="text-xs text-muted-foreground">
                        {tNode("cost-centers.voucherEntry", { voucherEntryId: row.voucherEntryId })}
                      </p>
                    )}
                  </div>
                  <span className="font-mono shrink-0">USD {Number(row.amountBase).toFixed(2)}</span>
                </div>
              ))}
              {!loadingActivity && activity?.activity?.length === 0 && (
                <p className="text-sm text-muted-foreground">{t("cost-centers.noAllocatedTransactionsIn")}</p>
              )}
            </div>
            <div className="flex justify-between gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={!activityOffset || loadingActivity}
                onClick={() => setActivityOffset((v) => Math.max(0, v - 50))}
              >
                {t("cost-centers.previous")}
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={loadingActivity || (activity?.activity?.length || 0) < 50}
                onClick={() => setActivityOffset((v) => v + 50)}
              >
                {t("cost-centers.next")}
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function TreatmentTotals({ balance }: { balance: ReturnType<typeof useCostCentersState>["balance"] }) {
  const { t, tNode } = useModuleTranslation(costCentersCatalog);
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
      {(balance?.byTreatment || []).map((row) => (
        <div key={row.costTreatment} className="rounded-md border p-3">
          <p className="text-xs text-muted-foreground">
            {row.costTreatment === "INVENTORY_COST" ? t("cost-centers.capitalizedInventory") : row.costTreatment}
          </p>
          <p className="font-mono font-semibold">
            USD {formatNumber(Number(row.amountBase), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
          <p className="text-xs text-muted-foreground">
            {tNode("cost-centers.allocations", { entryCount: row.entryCount })}
          </p>
        </div>
      ))}
    </div>
  );
}
