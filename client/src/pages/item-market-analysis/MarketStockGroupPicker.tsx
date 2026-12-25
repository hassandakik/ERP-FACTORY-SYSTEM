// Extracted from ./ItemMarketAnalysis.tsx
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useItemMarketAnalysisModel } from "./itemMarketAnalysisModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { itemMarketAnalysisCatalog } from "@/i18n/catalog/item-market-analysis";

export function MarketStockGroupPicker({ m }: { m: ReturnType<typeof useItemMarketAnalysisModel> }) {
  const { t } = useModuleTranslation(itemMarketAnalysisCatalog);
  return (
    <Popover open={m.stockGroupPopoverOpen} onOpenChange={m.setStockGroupPopoverOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          className="w-full sm:w-[190px] justify-between"
          data-testid="button-item-market-groups"
        >
          <span className="min-w-0 truncate">
            {m.selectedStockGroupNames.length === 0
              ? t("item-market-analysis.allStockGroups")
              : m.selectedStockGroupNames.length === 1
                ? m.selectedStockGroupNames[0]
                : t("item-market-analysis.stockGroups", { count: String(m.selectedStockGroupNames.length) })}
          </span>
          <ChevronDown className="ms-2 h-4 w-4 shrink-0" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-2" align="start" aria-label={t("item-market-analysis.allStockGroups")}>
        <label className="mb-1 flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start hover:bg-muted">
          <Checkbox
            checked={m.selectedStockGroupNames.length === 0}
            onCheckedChange={() => {
              m.setSelectedStockGroupNames([]);
              m.setExpandedItemCode(null);
              m.setExpandedSalePriceKey(null);
            }}
            className="h-4 w-4"
            data-testid="option-item-market-group-all"
          />
          <span className="text-sm">{t("item-market-analysis.allStockGroups")}</span>
        </label>
        <div className="max-h-72 space-y-1 overflow-y-auto">
          {m.stockGroups.map((groupName) => (
            <label
              key={groupName}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start hover:bg-muted"
            >
              <Checkbox
                checked={m.selectedStockGroupNames.includes(groupName)}
                onCheckedChange={() => m.toggleStockGroup(groupName)}
                className="h-4 w-4"
                data-testid={`option-item-market-group-${groupName}`}
              />
              <span className="min-w-0 flex-1 truncate text-sm">{groupName}</span>
            </label>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
