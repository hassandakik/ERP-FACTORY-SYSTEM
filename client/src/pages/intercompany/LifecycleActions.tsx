import { LoadingState, ErrorState } from "@/components/ui/page-state";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { useIntercompanyLifecycleContentState } from "./useIntercompanyLifecycleContentState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { intercompanyCatalog } from "@/i18n/catalog/intercompany";

type LifecycleState = ReturnType<typeof useIntercompanyLifecycleContentState>;
type Props = { state: LifecycleState; trade: NonNullable<LifecycleState["trade"]> };
export function LifecycleReceipt({ state, trade }: Props) {
  const { t, tNode } = useModuleTranslation(intercompanyCatalog);
  const {
    arrivalVerified,
    canReceive,
    companyId,
    costVerified,
    locationId,
    receive,
    receivingOptions,
    selectedCompany,
    setArrivalVerified,
    setCostVerified,
    setLocationId,
  } = state;
  return (
    <>
      {canReceiveHere(companyId, trade, selectedCompany) && (
        <div className="space-y-3 rounded-lg border p-4">
          <h3 className="font-semibold">{t("intercompany.receiveIntoThisErp")}</h3>
          <p className="text-sm text-muted-foreground">{t("intercompany.reclassifiesOnlyTheVerified")}</p>
          <Label htmlFor="ic-phase5-location">
            {tNode("intercompany.actualReceivingWarehouseIn", { destinationCompanyId: trade.destinationCompanyId })}
          </Label>
          <Select
            value={locationId || "__none__"}
            onValueChange={(value) => setLocationId(value === "__none__" ? "" : value)}
          >
            <SelectTrigger id="ic-phase5-location">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">{t("intercompany.chooseErpLocation")}</SelectItem>
              {receivingOptions.data?.locations.map((row) => (
                <SelectItem key={row.id} value={String(row.id)}>
                  {row.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {receivingOptions.isLoading && <LoadingState title={t("intercompany.verifyingTheErpWarehouse")} />}
          {receivingOptions.isError && (
            <ErrorState
              title={t("intercompany.couldNotVerifyThe")}
              description={receivingOptions.error?.message}
              actionLabel={t("intercompany.retry")}
              onAction={() => void receivingOptions.refetch()}
              actionPending={receivingOptions.isFetching}
            />
          )}
          {receivingOptions.isSuccess && (
            <p className="text-xs text-muted-foreground" data-testid="intercompany-inventory-account-status">
              {receivingOptions.data.inventoryAccountStatus === "ready"
                ? t("intercompany.verifiedErpInventoryAccount")
                : t("intercompany.noUniqueActiveErp")}
            </p>
          )}
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={arrivalVerified} onCheckedChange={(v) => setArrivalVerified(v === true)} />
            {t("intercompany.iVerifiedThePhysical")}
          </label>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={costVerified} onCheckedChange={(v) => setCostVerified(v === true)} />
            {t("intercompany.iVerifiedThisConfirmed")}
          </label>
          <Button disabled={!canReceive || receivingOptions.isError} onClick={() => receive.mutate()}>
            {receive.isPending ? t("intercompany.validatingStockAndGit") : t("intercompany.receiveStockAndPost")}
          </Button>
        </div>
      )}
    </>
  );
}
export function NormalizeAccounts({ state, trade }: Props) {
  const { t } = useModuleTranslation(intercompanyCatalog);
  const { normalizeInternalProfit, profitNettingConfirmed, selectedCompany, setProfitNettingConfirmed } = state;
  return (
    <>
      {!trade.accountingNetted && trade.state === "active" && !trade.received && !trade.canceled && (
        <div className="space-y-3 rounded-lg border p-4">
          <h3 className="font-semibold">{t("intercompany.normalizeOldIntercompanyAccoun")}</h3>
          <p className="text-sm text-muted-foreground">{t("intercompany.forAnOlderAt")}</p>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={profitNettingConfirmed} onCheckedChange={(v) => setProfitNettingConfirmed(v === true)} />
            {t("intercompany.iConfirmThatOnly")}
          </label>
          <Button
            disabled={
              !profitNettingConfirmed ||
              !["Owner", "Developer"].includes(selectedCompany?.role ?? "") ||
              normalizeInternalProfit.isPending
            }
            onClick={() => normalizeInternalProfit.mutate()}
          >
            {normalizeInternalProfit.isPending
              ? t("intercompany.verifyingOriginalVouchers")
              : t("intercompany.normalizeParentIntercompanyAcc")}
          </Button>
        </div>
      )}
    </>
  );
}
export function DeleteLinkedOrders({ state }: Props) {
  const { t } = useModuleTranslation(intercompanyCatalog);
  const { deleteBothConfirmed, deleteLinked, selectedCompany, setDeleteBothConfirmed } = state;
  return (
    <>
      <div className="space-y-3 rounded-lg border p-4">
        <h3 className="font-semibold">{t("intercompany.deleteOriginalLinkedPos")}</h3>
        <p className="text-sm text-muted-foreground">{t("intercompany.physicallyDeletesBothCompanies")}</p>
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={deleteBothConfirmed} onCheckedChange={(value) => setDeleteBothConfirmed(value === true)} />
          {t("intercompany.iUnderstandThatBoth")}
        </label>
        <Button
          variant="destructive"
          disabled={
            !deleteBothConfirmed ||
            !["Owner", "Developer"].includes(selectedCompany?.role ?? "") ||
            deleteLinked.isPending
          }
          onClick={() => deleteLinked.mutate()}
        >
          {deleteLinked.isPending ? t("intercompany.checkingBothCompanies") : t("intercompany.deleteLinkedPosAnd")}
        </Button>
      </div>
    </>
  );
}

function canReceiveHere(
  companyId: LifecycleState["companyId"],
  trade: Props["trade"],
  selectedCompany: LifecycleState["selectedCompany"]
) {
  return (
    companyId === trade.destinationCompanyId ||
    (selectedCompany?.companyType === "properties" && ["Owner", "Developer"].includes(selectedCompany?.role ?? ""))
  );
}
