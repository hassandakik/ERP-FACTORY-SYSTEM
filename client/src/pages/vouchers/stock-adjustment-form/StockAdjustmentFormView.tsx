import { format } from "date-fns";
import { formatNumber } from "@/lib/formatNumber";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Plus, FileDown, ChevronDown } from "lucide-react";
import type { StockAdjustmentFormModel } from "./useStockAdjustmentFormModel";
import { AdjustmentMobileRows } from "./AdjustmentMobileRows";
import { AdjustmentSpreadsheet } from "./AdjustmentSpreadsheet";
import { AdjustmentItemSidebar } from "./AdjustmentItemSidebar";
import { VoucherActionBar, VoucherOptionalSwitch } from "../VoucherActionBar";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";

export function StockAdjustmentFormView({ model }: { model: StockAdjustmentFormModel }) {
  const { t } = useModuleTranslation(vouchersCatalog);
  const {
    locations,
    stockAdjustmentForm,
    appendAdjustment,
    adjustmentEntries,
    consumptionTotal,
    productionTotal,
    displayAdjustmentTotal,
    stockAdjustmentMutation,
    handleExportProductionConsumptionVoucher,
    onStockAdjustmentSubmit,
    formatAmount,
    voucherIdToEdit,
  } = model;
  const totalQuantity = adjustmentEntries.reduce((sum, e) => sum + parseFloat(e.quantity || "0"), 0);
  const adjustmentSummary = t("vouchers.qtyTotal", {
    totalQuantity: formatNumber(totalQuantity),
    displayAdjustmentTotal: formatAmount(displayAdjustmentTotal),
  });

  return (
    <div className="space-y-4">
      <Card>
        <div className="p-5 max-sm:p-3">
          <div className="flex items-center gap-2 mb-5">
            <span className="text-sm font-semibold">{t("vouchers.productionConsumptionVoucher")}</span>
          </div>
          <Form {...stockAdjustmentForm}>
            <form
              noValidate
              onSubmit={voidAsync(stockAdjustmentForm.handleSubmit(onStockAdjustmentSubmit))}
              className="space-y-6"
            >
              {/* Header Row */}
              <div className="flex flex-col sm:flex-row items-start justify-between gap-4">
                <FormField
                  control={stockAdjustmentForm.control}
                  name="locationId"
                  render={({ field }) => (
                    <FormItem className="flex-1">
                      <FormLabel>{t("vouchers.location")}</FormLabel>
                      <Select
                        value={field.value > 0 ? field.value.toString() : ""}
                        onValueChange={(v) => field.onChange(parseInt(v))}
                      >
                        <FormControl>
                          <SelectTrigger data-testid="select-adjustment-location">
                            <SelectValue placeholder={t("vouchers.selectLocation")} />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {[...locations]
                            .sort((a, b) => (a.name || "").localeCompare(b.name || ""))
                            .map((loc) => (
                              <SelectItem key={loc.id} value={loc.id.toString()}>
                                {loc.name}
                              </SelectItem>
                            ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={stockAdjustmentForm.control}
                  name="voucherDate"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("vouchers.date")}</FormLabel>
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
                          onChange={(e) =>
                            field.onChange(e.target.value ? new Date(e.target.value + "T00:00:00") : new Date())
                          }
                          className="w-full sm:w-[200px]"
                          data-testid="input-adjustment-date"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              {/* Unified Production/Consumption Table + Sidebar */}
              <div className="flex flex-col xl:flex-row gap-4">
                {/* Phones: the entry cards sit directly in the form card (no card-in-card padding). */}
                <Card className="flex-1 overflow-hidden min-w-0 max-sm:border-0 max-sm:shadow-none max-sm:bg-transparent">
                  {/* Mobile: card-per-row */}
                  <AdjustmentMobileRows model={model} />

                  {/* Desktop: spreadsheet */}
                  <AdjustmentSpreadsheet model={model} />

                  {/* Total Section (phones: the mobile rows carry Add Row, the save bar the totals) */}
                  <div className="border-t bg-muted/20 p-4 hidden sm:block">
                    <div className="flex flex-wrap justify-between items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          appendAdjustment({
                            type: "CONSUME",
                            stockItemId: 0,
                            stockItemCode: "",
                            stockItemName: "",
                            quantity: "",
                            rate: "",
                          })
                        }
                        data-testid="button-add-adjustment-row"
                      >
                        <Plus className="h-4 w-4 me-2" />
                        {t("vouchers.addRow")}
                      </Button>
                      <div className="flex flex-wrap items-center gap-2 sm:gap-6">
                        <div className="text-xs text-muted-foreground">{t("vouchers.totalQty")}</div>
                        <div className="text-xs font-mono font-medium">
                          {formatNumber(adjustmentEntries.reduce((sum, e) => sum + parseFloat(e.quantity || "0"), 0))}
                        </div>
                        <div className="text-xs text-muted-foreground">{t("vouchers.consume")}</div>
                        <div className="text-xs font-mono font-medium text-destructive">
                          {formatAmount(consumptionTotal)}
                        </div>
                        <div className="text-xs text-muted-foreground">{t("vouchers.produce")}</div>
                        <div className="text-xs font-mono font-medium text-success-soft-foreground">
                          {formatAmount(productionTotal)}
                        </div>
                        <div className="text-sm font-semibold">{t("vouchers.total2")}</div>
                        <div className="text-sm font-bold font-mono" data-testid="text-adjustment-total">
                          {formatAmount(displayAdjustmentTotal)}
                        </div>
                      </div>
                    </div>
                  </div>
                </Card>

                {/* Item Search Sidebar */}
                <AdjustmentItemSidebar model={model} />
              </div>

              {/* Notes */}
              <AdjustmentNotesField stockAdjustmentForm={stockAdjustmentForm} />

              <VoucherActionBar
                isEditing={!!voucherIdToEdit}
                saving={stockAdjustmentMutation.isPending}
                disabled={adjustmentEntries.length === 0}
                saveTestId="button-save-adjustment-voucher"
                data-testid="adjustment-actions"
                summary={
                  <span className="font-mono text-sm tabular-nums text-muted-foreground" dir="ltr">
                    {adjustmentSummary}
                  </span>
                }
                phoneSummary={adjustmentSummary}
                optional={
                  <FormField
                    control={stockAdjustmentForm.control}
                    name="optional"
                    render={({ field }) => (
                      <VoucherOptionalSwitch
                        checked={field.value}
                        onCheckedChange={field.onChange}
                        data-testid="checkbox-adjustment-optional"
                      />
                    )}
                  />
                }
                secondary={
                  <ProductionConsumptionExportMenu
                    disabled={
                      adjustmentEntries.filter((e) => e.stockItemId > 0 && parseFloat(e.quantity) > 0).length === 0
                    }
                    onExport={handleExportProductionConsumptionVoucher}
                  />
                }
              />
            </form>
          </Form>
        </div>
      </Card>
    </div>
  );
}

function AdjustmentNotesField({
  stockAdjustmentForm,
}: {
  stockAdjustmentForm: StockAdjustmentFormModel["stockAdjustmentForm"];
}) {
  const { t } = useModuleTranslation(vouchersCatalog);
  return (
    <FormField
      control={stockAdjustmentForm.control}
      name="notes"
      render={({ field }) => (
        <FormItem>
          <FormLabel>{t("vouchers.notes")}</FormLabel>
          <FormControl>
            <Textarea
              {...field}
              placeholder={t("vouchers.additionalNotes")}
              rows={3}
              data-testid="input-adjustment-notes"
            />
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

function ProductionConsumptionExportMenu({
  disabled,
  onExport,
}: {
  disabled: boolean;
  onExport: (detailed: boolean) => Promise<void>;
}) {
  const { t } = useModuleTranslation(vouchersCatalog);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" disabled={disabled} data-testid="button-export-production-consumption">
          <FileDown className="h-4 w-4 me-2" />
          {t("vouchers.export")}
          <ChevronDown className="h-4 w-4 ms-1" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={voidAsync(() => onExport(false))} data-testid="export-prod-cons-summary">
          {t("vouchers.summaryExport")}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={voidAsync(() => onExport(true))} data-testid="export-prod-cons-detailed">
          {t("vouchers.detailedExport")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
