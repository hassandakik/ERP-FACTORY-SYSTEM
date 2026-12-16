// Extracted from ./ItemMarketAnalysis.tsx
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useItemMarketAnalysisModel } from "./itemMarketAnalysisModel";

export function MarketStockGroupPicker({ m }: { m: ReturnType<typeof useItemMarketAnalysisModel> }) {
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
              ? "All Stock Groups"
              : m.selectedStockGroupNames.length === 1
                ? m.selectedStockGroupNames[0]
                : `${m.selectedStockGroupNames.length} Stock Groups`}
          </span>
          <ChevronDown className="ms-2 h-4 w-4 shrink-0" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-2" align="start">
        <button
          type="button"
          className="mb-1 flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start hover:bg-muted"
          onClick={() => {
            m.setSelectedStockGroupNames([]);
            m.setExpandedItemCode(null);
            m.setExpandedSalePriceKey(null);
          }}
          data-testid="option-item-market-group-all"
        >
          <Checkbox checked={m.selectedStockGroupNames.length === 0} className="h-4 w-4" />
          <span className="text-sm">All Stock Groups</span>
        </button>
        <div className="max-h-72 space-y-1 overflow-y-auto">
          {m.stockGroups.map((groupName) => (
            <button
              type="button"
              key={groupName}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start hover:bg-muted"
              onClick={() => m.toggleStockGroup(groupName)}
              data-testid={`option-item-market-group-${groupName}`}
            >
              <Checkbox checked={m.selectedStockGroupNames.includes(groupName)} className="h-4 w-4" />
              <span className="min-w-0 flex-1 truncate text-sm">{groupName}</span>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
