// Extracted from ./ProductionTabPanel.tsx
import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { productionOverviewExport } from "./productionOverviewExport";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ChevronRight, ChevronLeft, CalendarDays } from "lucide-react";
import type { Preset } from "../types";
import { labelled } from "../../shared/factoryA11yProps";
import { useProductionTabPanelState } from "./ProductionTabPanelSection";

function ProductionOverviewExportMenu({
  data,
  costsHidden,
  valuationMode,
}: Pick<ReturnType<typeof useProductionTabPanelState>, "data" | "costsHidden" | "valuationMode">) {
  const projection = useUsdReportProjection();
  const overviewExport = productionOverviewExport(data, costsHidden, valuationMode, projection);
  return (
    <RowsExportMenu
      title="Production Overview"
      sheetName="Products"
      rows={overviewExport.products}
      columns={overviewExport.productColumns}
      extraSheets={[{ name: "Mix Batches", rows: overviewExport.batches, columns: overviewExport.batchColumns }]}
      period={{ from: data?.from ?? null, to: data?.to ?? null }}
      currencyCode={projection.currencyCode}
      resource="factory.production"
    />
  );
}

export function ProductionControls({ state }: { state: ReturnType<typeof useProductionTabPanelState> }) {
  const {
    stepDates,
    preset,
    setPreset,
    presets,
    customFrom,
    customTo,
    setCustomFrom,
    setCustomTo,
    data,
    costsHidden,
    valuationMode,
    setValuationMode,
  } = state;
  return (
    <div className="production-premium-topbar">
      <div className="production-premium-heading">
        <h2>
          Production <span>Overview</span>
        </h2>
        <p>Monitor production, batches, costs and profitability</p>
      </div>
      <div className="production-premium-controls">
        {renderProductionDates(state)}

        <ProductionOverviewExportMenu {...{ data, costsHidden, valuationMode }} />

        {data && !costsHidden && (
          <div
            className="inline-flex items-center rounded-md border bg-muted/40 p-0.5"
            data-testid="production-valuation-toggle"
          >
            <Button
              type="button"
              size="sm"
              variant={valuationMode === "selling" ? "default" : "ghost"}
              className="h-8 px-3"
              onClick={() => setValuationMode("selling")}
              data-testid="button-valuation-selling"
            >
              Selling Price
            </Button>
            <Button
              type="button"
              size="sm"
              variant={valuationMode === "cost" ? "default" : "ghost"}
              className="h-8 px-3"
              onClick={() => setValuationMode("cost")}
              data-testid="button-valuation-cost"
            >
              Cost Price
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

function renderProductionDates(state: ReturnType<typeof useProductionTabPanelState>) {
  const { stepDates, preset, setPreset, presets, customFrom, customTo, setCustomFrom, setCustomTo } = state;
  return (
    <>
      <Button
        size="icon"
        variant="outline"
        onClick={() => stepDates(-1)}
        data-testid="button-date-prev"
        title="Previous day"
      >
        <ChevronLeft className="h-4 w-4 rtl:-scale-x-100" />
      </Button>
      <Select value={preset} onValueChange={(v) => setPreset(v as Preset)}>
        <SelectTrigger className="w-40" aria-label="Report period" data-testid="select-preset">
          <CalendarDays className="h-4 w-4 shrink-0 text-blue-500" aria-hidden="true" />
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {presets.map((p) => (
            <SelectItem key={p.key} value={p.key} data-testid={`option-preset-${p.key}`}>
              {p.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {preset === "custom" && (
        <div className="flex items-center gap-2 flex-wrap">
          <input
            type="date"
            value={customFrom}
            onChange={(e) => setCustomFrom(e.target.value)}
            className="border rounded-md px-2 py-1 text-sm bg-background text-foreground"
            {...labelled("From", "input-custom-from")}
          />
          <span className="text-muted-foreground text-sm">to</span>
          <input
            type="date"
            value={customTo}
            onChange={(e) => setCustomTo(e.target.value)}
            className="border rounded-md px-2 py-1 text-sm bg-background text-foreground"
            {...labelled("To", "input-custom-to")}
          />
        </div>
      )}
      <Button
        size="icon"
        variant="outline"
        onClick={() => stepDates(1)}
        data-testid="button-date-next"
        title="Next day"
      >
        <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />
      </Button>
    </>
  );
}
