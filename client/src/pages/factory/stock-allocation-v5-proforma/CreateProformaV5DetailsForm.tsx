import type { Dispatch, SetStateAction } from "react";
// Extracted from ./CreateProformaV5Drawer.tsx to keep that module under the source-size cap.
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Container } from "lucide-react";
import { cn } from "@/lib/utils";
import { useCreateProformaV5DrawerState } from "./useCreateProformaV5DrawerState";
import { CreateProformaV5StockToolbar } from "./CreateProformaV5StockToolbar";
import { V5_ACTIVE_SWITCH, V5_CONTAINER_COUNT_INPUT, V5_SEND_TO_LOADING_SWITCH } from "../shared/proformaA11y";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

export function CreateProformaV5DetailsForm({
  appliedPrice,
  applyCatalogProductionPrice,
  applyCatalogSellingPrice,
  articleRows,
  containerCount,
  customerId,
  customerPriceListQuery,
  customersQuery,
  destination,
  draftStatus,
  errors,
  garbageWipersCount,
  hideNonPositive,
  isActive,
  negativeCount,
  nonPositiveCount,
  productsQuery,
  proformaName,
  sendToLoading,
  setAppliedPrice,
  setContainerCount,
  setCustomerId,
  setDestination,
  setErrors,
  setHideNonPositive,
  setIsActive,
  setProformaName,
  setSellingPrices,
  setSendToLoading,
  setShowGarbageWipers,
  setShowNegativeOnly,
  showGarbageWipers,
  showZeroItems,
  setShowZeroItems,
  zeroItemCount,
  showNegativeOnly,
}: Pick<
  ReturnType<typeof useCreateProformaV5DrawerState>,
  | "appliedPrice"
  | "applyCatalogProductionPrice"
  | "applyCatalogSellingPrice"
  | "articleRows"
  | "containerCount"
  | "customerId"
  | "customerPriceListQuery"
  | "customersQuery"
  | "destination"
  | "draftStatus"
  | "errors"
  | "garbageWipersCount"
  | "hideNonPositive"
  | "isActive"
  | "negativeCount"
  | "nonPositiveCount"
  | "productsQuery"
  | "proformaName"
  | "sendToLoading"
  | "setAppliedPrice"
  | "setContainerCount"
  | "setCustomerId"
  | "setDestination"
  | "setErrors"
  | "setHideNonPositive"
  | "setIsActive"
  | "setProformaName"
  | "setSellingPrices"
  | "setSendToLoading"
  | "setShowGarbageWipers"
  | "setShowNegativeOnly"
  | "showGarbageWipers"
  | "showZeroItems"
  | "setShowZeroItems"
  | "zeroItemCount"
  | "showNegativeOnly"
>) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <div className="mx-3 flex flex-col gap-3 rounded-t-xl border bg-card/70 p-3.5 shadow-sm sm:mx-5 sm:p-4">
      {/* Row 1 — form fields */}
      <div className="flex flex-wrap gap-3 items-end">
        <div className="flex flex-col gap-1.5 min-w-[180px] flex-1">
          <Label htmlFor="v5-proforma-customer" className="text-xs font-medium">
            {t("factory-sales.customer")} <span className="text-destructive">*</span>
          </Label>
          <Select
            value={customerId}
            onValueChange={(v) => {
              setCustomerId(v);
              setErrors((p) => {
                const n = { ...p };
                delete n.customerId;
                return n;
              });
            }}
          >
            <SelectTrigger
              id="v5-proforma-customer"
              data-testid="select-v5-proforma-customer"
              className={cn(errors.customerId && "border-destructive")}
            >
              <SelectValue placeholder={t("factory-sales.selectCustomer2")} />
            </SelectTrigger>
            <SelectContent>
              {customersQuery.isLoading && (
                <SelectItem value="__loading" disabled>
                  {t("factory-sales.loading")}
                </SelectItem>
              )}
              {(customersQuery.data || []).map((c) => (
                <SelectItem key={c.id} value={String(c.id)}>
                  {c.legalName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {errors.customerId && <p className="text-xs text-destructive">{errors.customerId}</p>}
        </div>

        <div className="flex flex-col gap-1.5 min-w-[180px] flex-1">
          <Label htmlFor="v5-proforma-name" className="text-xs font-medium">
            {t("factory-sales.proformaName")} <span className="text-destructive">*</span>
          </Label>
          <Input
            id="v5-proforma-name"
            data-testid="input-v5-proforma-name"
            value={proformaName}
            onChange={(e) => {
              setProformaName(e.target.value);
              setErrors((p) => {
                const n = { ...p };
                delete n.proformaName;
                return n;
              });
            }}
            placeholder={t("factory-sales.eGProforma001")}
            className={cn(errors.proformaName && "border-destructive")}
          />
          {errors.proformaName && <p className="text-xs text-destructive">{errors.proformaName}</p>}
        </div>

        <div className="flex flex-col gap-1.5 min-w-[180px] flex-1">
          <Label htmlFor="v5-proforma-destination" className="text-xs font-medium">
            {t("factory-sales.destination2")} <span className="text-destructive">*</span>
          </Label>
          <Input
            id="v5-proforma-destination"
            data-testid="input-v5-proforma-destination"
            value={destination}
            onChange={(e) => {
              setDestination(e.target.value);
              setErrors((p) => {
                const next = { ...p };
                delete next.destination;
                return next;
              });
            }}
            placeholder={t("factory-sales.eGLShi")}
            list="v5-proforma-destinations"
            className={cn(errors.destination && "border-destructive")}
          />
          <datalist id="v5-proforma-destinations">
            <option value="L'SHI" />
            <option value="MALI" />
            <option value="KINSHASA" />
          </datalist>
          {errors.destination && <p className="text-xs text-destructive">{errors.destination}</p>}
        </div>

        <div className="flex flex-col gap-1.5">
          <Label className="text-xs font-medium">{t("factory-sales.status")}</Label>
          <ActiveSection isActive={isActive} setIsActive={setIsActive} />
        </div>

        <div className="flex flex-col gap-1.5 border-s ps-3">
          <Label className="text-xs font-medium flex items-center gap-1">
            <Container className="h-3 w-3" />
            {t("factory-sales.sendToLoading")}
          </Label>
          <div className="flex items-center gap-2 h-9">
            <Switch checked={sendToLoading} onCheckedChange={setSendToLoading} {...V5_SEND_TO_LOADING_SWITCH} />
            <span className="text-sm text-muted-foreground">
              {sendToLoading ? t("factory-sales.yes") : t("factory-sales.no")}
            </span>
          </div>
        </div>

        {sendToLoading && (
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs font-medium">{t("factory-sales.containers")}</Label>
            <NumericInput
              min={1}
              max={100}
              value={containerCount}
              onChange={(e) => setContainerCount(e.target.value)}
              {...V5_CONTAINER_COUNT_INPUT}
              data-testid="input-v5-container-count"
            />
          </div>
        )}
      </div>

      {/* Row 2 — view filters + price actions (only shown when relevant) */}
      {(zeroItemCount > 0 || nonPositiveCount > 0 || negativeCount > 0 || productsQuery.data) && (
        <CreateProformaV5StockToolbar
          appliedPrice={appliedPrice}
          applyCatalogProductionPrice={applyCatalogProductionPrice}
          applyCatalogSellingPrice={applyCatalogSellingPrice}
          articleRows={articleRows}
          customerId={customerId}
          customerPriceListQuery={customerPriceListQuery}
          destination={destination}
          draftStatus={draftStatus}
          garbageWipersCount={garbageWipersCount}
          hideNonPositive={hideNonPositive}
          negativeCount={negativeCount}
          nonPositiveCount={nonPositiveCount}
          productsQuery={productsQuery}
          setAppliedPrice={setAppliedPrice}
          setHideNonPositive={setHideNonPositive}
          setSellingPrices={setSellingPrices}
          setShowGarbageWipers={setShowGarbageWipers}
          setShowNegativeOnly={setShowNegativeOnly}
          showGarbageWipers={showGarbageWipers}
          showZeroItems={showZeroItems}
          setShowZeroItems={setShowZeroItems}
          zeroItemCount={zeroItemCount}
          showNegativeOnly={showNegativeOnly}
        />
      )}
    </div>
  );
}

function ActiveSection({
  isActive,
  setIsActive,
}: {
  isActive: boolean;
  setIsActive: Dispatch<SetStateAction<boolean>>;
}) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <div className="flex items-center gap-2 h-9">
      <Switch checked={isActive} onCheckedChange={setIsActive} {...V5_ACTIVE_SWITCH} />
      <span className="text-sm text-muted-foreground">
        {isActive ? t("factory-sales.active") : t("factory-sales.inactive")}
      </span>
    </div>
  );
}
