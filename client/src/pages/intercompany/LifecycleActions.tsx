import { LoadingState, ErrorState } from "@/components/ui/page-state";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { useIntercompanyLifecycleContentState } from "./useIntercompanyLifecycleContentState";

type LifecycleState = ReturnType<typeof useIntercompanyLifecycleContentState>;
type Props = { state: LifecycleState; trade: NonNullable<LifecycleState["trade"]> };
export function LifecycleReceipt({ state, trade }: Props) {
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
          <h3 className="font-semibold">Receive into this ERP company</h3>
          <p className="text-sm text-muted-foreground">
            Reclassifies only the verified linked cost from Goods in Transit into the ERP INVENTORY account. Existing
            negative-stock or residual-value situations are refused.
          </p>
          <Label htmlFor="ic-phase5-location">Actual receiving warehouse in ERP #{trade.destinationCompanyId}</Label>
          <Select
            value={locationId || "__none__"}
            onValueChange={(value) => setLocationId(value === "__none__" ? "" : value)}
          >
            <SelectTrigger id="ic-phase5-location">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">Choose ERP location</SelectItem>
              {receivingOptions.data?.locations.map((row) => (
                <SelectItem key={row.id} value={String(row.id)}>
                  {row.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {receivingOptions.isLoading && <LoadingState title="Verifying the ERP warehouse and INVENTORY account…" />}
          {receivingOptions.isError && (
            <ErrorState
              title="Could not verify the ERP warehouse and INVENTORY account"
              description={receivingOptions.error?.message}
              actionLabel="Retry"
              onAction={() => void receivingOptions.refetch()}
              actionPending={receivingOptions.isFetching}
            />
          )}
          {receivingOptions.isSuccess && (
            <p className="text-xs text-muted-foreground" data-testid="intercompany-inventory-account-status">
              {receivingOptions.data.inventoryAccountStatus === "ready"
                ? "Verified ERP INVENTORY account automatically selected."
                : "No unique active ERP INVENTORY asset account exists. Resolve the account in the destination ERP before receiving."}
            </p>
          )}
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={arrivalVerified} onCheckedChange={(v) => setArrivalVerified(v === true)} />I verified the
            physical goods arrived at this ERP warehouse
          </label>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={costVerified} onCheckedChange={(v) => setCostVerified(v === true)} />I verified this
            confirmed landed cost includes all approved charges
          </label>
          <Button disabled={!canReceive || receivingOptions.isError} onClick={() => receive.mutate()}>
            {receive.isPending ? "Validating stock and GIT…" : "Receive stock and post GIT reclassification"}
          </Button>
        </div>
      )}
    </>
  );
}
export function NormalizeAccounts({ state, trade }: Props) {
  const { normalizeInternalProfit, profitNettingConfirmed, selectedCompany, setProfitNettingConfirmed } = state;
  return (
    <>
      {!trade.accountingNetted && trade.state === "active" && !trade.received && !trade.canceled && (
        <div className="space-y-3 rounded-lg border p-4">
          <h3 className="font-semibold">Normalize old intercompany accounting</h3>
          <p className="text-sm text-muted-foreground">
            For an older at-cost imported PO, clear the technical internal Sales and COGS balances with an audited
            journal. The parent intercompany debit and external supplier credit stay unchanged. No cash, stock, or
            original voucher is removed.
          </p>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={profitNettingConfirmed} onCheckedChange={(v) => setProfitNettingConfirmed(v === true)} />
            I confirm that only technical internal Sales and COGS should be netted.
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
              ? "Verifying original vouchers…"
              : "Normalize parent intercompany accounts"}
          </Button>
        </div>
      )}
    </>
  );
}
export function DeleteLinkedOrders({ state }: Props) {
  const { deleteBothConfirmed, deleteLinked, selectedCompany, setDeleteBothConfirmed } = state;
  return (
    <>
      <div className="space-y-3 rounded-lg border p-4">
        <h3 className="font-semibold">Delete original linked POs and vouchers</h3>
        <p className="text-sm text-muted-foreground">
          Physically deletes both companies' connected POs, their original vouchers and the unused linked container in
          one transaction. Creates no reversal vouchers. Only allowed before receipt, payments, shared charges or other
          activity. The deletion audit remains.
        </p>
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={deleteBothConfirmed} onCheckedChange={(value) => setDeleteBothConfirmed(value === true)} />
          I understand that both companies' POs and original vouchers will be permanently deleted.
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
          {deleteLinked.isPending ? "Checking both companies…" : "Delete linked POs and vouchers"}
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
