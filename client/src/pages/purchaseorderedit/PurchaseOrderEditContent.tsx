// Extracted from ./PurchaseOrderEdit.tsx
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, RefreshCw, FileText, Users, Container, Coins, Activity } from "lucide-react";
import { usePurchaseOrderEditState } from "./usePurchaseOrderEditState";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { purchaseordereditCatalog } from "@/i18n/catalog/purchaseorderedit";

/** Statuses an order can have. */
function OrderStatusOptions() {
  const { t } = useModuleTranslation(purchaseordereditCatalog);
  return (
    <SelectContent>
      <SelectItem value="Open">{t("purchaseorderedit.open")}</SelectItem>
      <SelectItem value="Closed">{t("purchaseorderedit.closed")}</SelectItem>
    </SelectContent>
  );
}

export function PurchaseOrderEditContent({
  currency,
  isNew,
  po,
  poNumber,
  nextPoNumber,
  setCurrency,
  setPoNumber,
  setStatus,
  status,
}: Pick<
  ReturnType<typeof usePurchaseOrderEditState>,
  "currency" | "isNew" | "po" | "poNumber" | "nextPoNumber" | "setCurrency" | "setPoNumber" | "setStatus" | "status"
>) {
  const { t } = useModuleTranslation(purchaseordereditCatalog);
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 xl:grid-cols-5">
      <div className="rounded-lg border bg-card p-3 space-y-1 min-w-0">
        <Label className="flex items-center gap-2 text-muted-foreground" htmlFor="poNumber">
          <FileText className="size-4 text-primary" />
          {t("purchaseorderedit.poNumber")}
        </Label>
        <div className="flex gap-2">
          <Input
            id="poNumber"
            value={poNumber}
            onChange={(event) => setPoNumber(event.target.value)}
            data-testid="input-po-number"
            placeholder={isNew ? t("purchaseorderedit.autoGenerating") : undefined}
          />
          {isNew && (
            <Button
              type="button"
              size="icon"
              variant="outline"
              data-testid="button-generate-po-number"
              title={t("purchaseorderedit.generateANewPo")}
              onClick={voidAsync(() =>
                nextPoNumber.refetch().then((result) => {
                  if (result.data?.poNumber) setPoNumber(result.data.poNumber);
                })
              )}
              disabled={nextPoNumber.isFetching}
            >
              {nextPoNumber.isFetching ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
            </Button>
          )}
        </div>
      </div>
      <OrderIdentityCards po={po} />
      <OrderStatusFields {...{ currency, setCurrency, po, status, setStatus }} />
    </div>
  );
}

function OrderIdentityCards({ po }: { po: ReturnType<typeof usePurchaseOrderEditState>["po"] }) {
  const { t } = useModuleTranslation(purchaseordereditCatalog);
  return (
    <>
      {" "}
      <div className="rounded-lg border bg-card p-3 space-y-2 min-w-0">
        <Label className="flex items-center gap-2 text-muted-foreground">
          <Users className="size-4 text-primary" />
          {t("purchaseorderedit.supplier2")}
        </Label>
        <p className="font-semibold truncate" title={po?.supplierName}>
          {po?.supplierName} ({po?.supplierCode})
        </p>
      </div>
      <div className="rounded-lg border bg-card p-3 space-y-2 min-w-0">
        <Label className="flex items-center gap-2 text-muted-foreground">
          <Container className="size-4 text-primary" />
          {t("purchaseorderedit.containerLabel")}
        </Label>
        <p className="font-semibold truncate" title={po?.containerNumber}>
          {po?.containerNumber}
        </p>
      </div>
    </>
  );
}

function OrderStatusFields({
  currency,
  setCurrency,
  po,
  status,
  setStatus,
}: Pick<ReturnType<typeof usePurchaseOrderEditState>, "currency" | "setCurrency" | "po" | "status" | "setStatus">) {
  const { t } = useModuleTranslation(purchaseordereditCatalog);
  return (
    <>
      {" "}
      <div className="rounded-lg border bg-card p-3 space-y-1 min-w-0">
        <Label className="flex items-center gap-2 text-muted-foreground" htmlFor="currency">
          <Coins className="size-4 text-primary" />
          {t("purchaseorderedit.currency")}
        </Label>
        <Select value={currency} onValueChange={setCurrency} disabled={po?.currency === "ZMW"}>
          <SelectTrigger id="currency" data-testid="select-currency">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="USD">USD</SelectItem>
            <SelectItem value="EUR">EUR</SelectItem>
            <SelectItem value="GBP">GBP</SelectItem>
            <SelectItem value="CFA">CFA</SelectItem>
            {po?.currency === "ZMW" && <SelectItem value="ZMW">{t("purchaseorderedit.zmwLocked")}</SelectItem>}
          </SelectContent>
        </Select>
      </div>
      <div className="rounded-lg border bg-card p-3 space-y-1 min-w-0">
        <Label className="flex items-center gap-2 text-muted-foreground" htmlFor="status">
          <Activity className="size-4 text-primary" />
          {t("purchaseorderedit.status")}
        </Label>
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger id="status" data-testid="select-status">
            <SelectValue />
          </SelectTrigger>
          <OrderStatusOptions />
        </Select>
      </div>
    </>
  );
}
