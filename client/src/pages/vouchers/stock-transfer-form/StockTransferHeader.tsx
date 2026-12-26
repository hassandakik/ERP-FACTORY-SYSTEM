import { format } from "date-fns";
import { CalendarDays, LayoutGrid, MapPin, Upload, Warehouse } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Form, FormControl, FormField, FormItem, FormLabel } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StockTransferDesktopEntries } from "./StockTransferDesktopEntries";
import { StockTransferFooterAndDialogs } from "./StockTransferFooterAndDialogs";
import { StockTransferMobileEntries } from "./StockTransferMobileEntries";
import { StockTransferSidebars } from "./StockTransferSidebars";
import { StockTransferTotals } from "./StockTransferTotals";
import type { StockTransferFormModel } from "./useStockTransferFormModel";
import { voidAsync } from "@/lib/voidAsync";
import { clientLog } from "@/lib/clientLog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";

/** The POS "From" location: a select when the cashier works at several locations. */
function PosSourcePicker({ model }: { model: StockTransferFormModel }) {
  const { t } = useModuleTranslation(vouchersCatalog);
  const { isPOS, myLocations, locations } = model;
  const { posSelectedSourceId, setPosSelectedSourceId, posSelectedSourceName, posLocationName, stockTransferForm } =
    model.lines;
  const { setTransferInventorySource } = model.lookup;
  return (
    <div className="flex items-center gap-2">
      <span className="pos-transfer-field-label text-sm text-muted-foreground">
        {isPOS && <Warehouse className="h-4 w-4" aria-hidden="true" />}
        {t("vouchers.from2")}
      </span>
      {myLocations.length > 1 ? (
        <Select
          value={posSelectedSourceId?.toString() || ""}
          onValueChange={(v) => {
            const newId = Number(v);
            if (!Number.isInteger(newId) || newId <= 0) return;
            const newName = locations.find((l) => l.id === newId)?.name || "";
            setPosSelectedSourceId(newId);
            setTransferInventorySource(newId);
            const curEntries = stockTransferForm.getValues("entries");
            curEntries.forEach((_, index) => {
              stockTransferForm.setValue(`entries.${index}.sourceLocationId`, newId);
              stockTransferForm.setValue(`entries.${index}.sourceLocationName`, newName);
              stockTransferForm.setValue(`entries.${index}.stockItemId`, 0);
              stockTransferForm.setValue(`entries.${index}.stockItemName`, "");
              stockTransferForm.setValue(`entries.${index}.quantity`, "");
            });
          }}
        >
          <SelectTrigger
            className="pos-transfer-control w-full sm:w-[180px]"
            aria-label={t("vouchers.from3")}
            data-testid="select-source-location-pos"
          >
            <SelectValue placeholder={t("vouchers.selectSource")} />
          </SelectTrigger>
          <SelectContent>
            {myLocations.map((l) => (
              <SelectItem key={l.id} value={String(l.id)}>
                {l.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : (
        <span className="pos-transfer-source-name font-medium">{posSelectedSourceName || posLocationName}</span>
      )}
    </div>
  );
}

export function StockTransferHeader({ model }: { model: StockTransferFormModel }) {
  const { t } = useModuleTranslation(vouchersCatalog);
  const { isPOS, voucherIdToEdit, locations, setLocation, setImportDialogOpen, setPosImportDialogOpen } = model;
  const { stockTransferForm } = model.lines;
  const { transferInventorySource } = model.lookup;

  return (
    <div
      className={
        isPOS
          ? "pos-transfer-toolbar flex flex-wrap items-center gap-3 mb-4"
          : "flex flex-wrap items-center gap-2 sm:gap-4 mb-4"
      }
    >
      {isPOS && <PosSourcePicker model={model} />}
      <FormField
        control={stockTransferForm.control}
        name="destinationLocationId"
        render={({ field }) => {
          const destinationId = Number(field.value);
          return (
            <FormItem className="flex items-center gap-2 space-y-0 max-sm:w-full max-sm:flex-col max-sm:items-stretch max-sm:gap-1">
              <FormLabel className="pos-transfer-field-label text-sm text-muted-foreground whitespace-nowrap">
                {isPOS && <MapPin className="h-4 w-4" aria-hidden="true" />}
                {t("vouchers.to")}
              </FormLabel>
              <Select
                value={Number.isInteger(destinationId) && destinationId > 0 ? String(destinationId) : ""}
                onValueChange={(value) => {
                  const nextLocationId = Number(value);
                  if (!Number.isInteger(nextLocationId) || nextLocationId <= 0) return;
                  field.onChange(nextLocationId);
                }}
              >
                <FormControl>
                  <SelectTrigger
                    className={isPOS ? "pos-transfer-control w-full sm:w-[240px]" : "w-full sm:w-[200px]"}
                    data-testid="select-destination-location"
                  >
                    <SelectValue placeholder={t("vouchers.selectDestination")} />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  {[...locations]
                    .filter((l) => l.id !== transferInventorySource)
                    .sort((a, b) => (a.name || "").localeCompare(b.name || ""))
                    .map((location) => (
                      <SelectItem key={location.id} value={location.id.toString()}>
                        {location.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </FormItem>
          );
        }}
      />
      <FormField
        control={stockTransferForm.control}
        name="voucherDate"
        render={({ field }) => (
          <FormItem className="flex items-center gap-2 space-y-0 max-sm:w-full max-sm:flex-col max-sm:items-stretch max-sm:gap-1">
            <FormLabel className="pos-transfer-field-label text-sm text-muted-foreground whitespace-nowrap">
              {isPOS && <CalendarDays className="h-4 w-4" aria-hidden="true" />}
              {t("vouchers.date2")}
            </FormLabel>
            <FormControl>
              <Input
                type="date"
                value={
                  field.value instanceof Date
                    ? format(field.value, "yyyy-MM-dd")
                    : typeof field.value === "string"
                      ? field.value
                      : ""
                }
                onChange={(e) => field.onChange(e.target.value ? new Date(e.target.value + "T00:00:00") : new Date())}
                className={isPOS ? "pos-transfer-control w-full sm:w-[175px]" : "w-full sm:w-[160px]"}
                data-testid="input-transfer-date"
              />
            </FormControl>
          </FormItem>
        )}
      />
      <div className="flex-1 max-sm:hidden" />
      {!isPOS && voucherIdToEdit && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setLocation(`/stock-transfer-order?edit=${voucherIdToEdit}`)}
          data-testid="button-switch-to-order-view"
        >
          <LayoutGrid className="h-4 w-4 me-2" />
          {t("vouchers.orderView")}
        </Button>
      )}
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => (isPOS ? setPosImportDialogOpen(true) : setImportDialogOpen(true))}
        data-testid="button-open-import-dialog"
        className={isPOS ? "pos-transfer-import" : undefined}
      >
        <Upload className="h-4 w-4 me-2" />
        {t("vouchers.import")}
      </Button>
    </div>
  );
}

/**
 * A failed save is already reported by the mutation's onError toast; catching it here keeps the
 * rejection from escaping react-hook-form's submit handler as an unhandled promise rejection.
 */
function submitReportingFailuresOnce(submit: StockTransferFormModel["onStockTransferSubmit"]) {
  return (data: Parameters<typeof submit>[0]) => submit(data).catch(() => undefined);
}

export function StockTransferFormView({ model }: { model: StockTransferFormModel }) {
  const { t } = useModuleTranslation(vouchersCatalog);
  const { onStockTransferSubmit, toast } = model;
  const { stockTransferForm } = model.lines;

  return (
    <div className={model.isPOS ? "pos-transfer-form space-y-4" : "space-y-4"}>
      <Form {...stockTransferForm}>
        <form
          noValidate
          className={model.isPOS ? "pos-transfer-panel" : undefined}
          onSubmit={voidAsync(
            stockTransferForm.handleSubmit(submitReportingFailuresOnce(onStockTransferSubmit), (errors) => {
              clientLog.error("Stock Transfer Form Validation Errors:", errors);
              toast({
                title: t("vouchers.formValidationError"),
                description:
                  Object.values(errors)
                    .map((error) => error?.message || JSON.stringify(error))
                    .join(", ") || t("vouchers.pleaseCheckAllFields"),
                variant: "destructive",
              });
            })
          )}
        >
          <StockTransferHeader model={model} />
          <div className="flex flex-col xl:flex-row gap-4">
            <Card
              className={
                model.isPOS ? "pos-transfer-table flex-1 overflow-hidden min-w-0" : "flex-1 overflow-hidden min-w-0"
              }
            >
              <StockTransferMobileEntries model={model} />
              <StockTransferDesktopEntries model={model} />
              <StockTransferTotals model={model} />
            </Card>
            <StockTransferSidebars model={model} />
          </div>
          <StockTransferFooterAndDialogs model={model} />
        </form>
      </Form>
    </div>
  );
}
