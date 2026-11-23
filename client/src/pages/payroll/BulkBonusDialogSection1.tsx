// Extracted from ./BulkBonusDialog.tsx
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { encodeLocationOption } from "./payrollUtils";
import { Loader2, RefreshCw } from "lucide-react";
import type { BulkDialogsProps } from "./BulkDialogs";
import type { useCurrencyContext } from "@/contexts/CurrencyContext";

export function BulkBonusDialogSection1({
  bulkBonusAutoMonth,
  setBulkBonusAutoMonth,
  bulkBonusAutoStart,
  setBulkBonusAutoStart,
  bulkBonusAutoEnd,
  setBulkBonusAutoEnd,
  autoCalculateBonuses,
  bulkBonusAutoLoading,
  bulkBonusAutoPctLocationId,
  setBulkBonusAutoPctLocationId,
  locations,
  allCompanyLocations,
}: {
  bulkBonusAutoMonth: "thisMonth" | "custom";
  setBulkBonusAutoMonth: (v: "thisMonth" | "custom") => void;
  bulkBonusAutoStart: string;
  setBulkBonusAutoStart: (v: string) => void;
  bulkBonusAutoEnd: string;
  setBulkBonusAutoEnd: (v: string) => void;
  autoCalculateBonuses: () => void;
  bulkBonusAutoLoading: boolean;
  bulkBonusAutoPctLocationId: string;
  setBulkBonusAutoPctLocationId: (v: string) => void;
  locations: {
    formatAmount: ReturnType<typeof useCurrencyContext>["formatAmount"];
    bulkBonusDialogOpen: BulkDialogsProps["bulkBonusDialogOpen"];
    setBulkBonusStep: BulkDialogsProps["setBulkBonusStep"];
    setBulkBonusDialogOpen: BulkDialogsProps["setBulkBonusDialogOpen"];
    bulkBonusStep: BulkDialogsProps["bulkBonusStep"];
    bulkBonusDate: BulkDialogsProps["bulkBonusDate"];
    setBulkBonusDate: BulkDialogsProps["setBulkBonusDate"];
    bulkBonusNotes: BulkDialogsProps["bulkBonusNotes"];
    setBulkBonusNotes: BulkDialogsProps["setBulkBonusNotes"];
    bulkBonusAutoMonth: BulkDialogsProps["bulkBonusAutoMonth"];
    setBulkBonusAutoMonth: BulkDialogsProps["setBulkBonusAutoMonth"];
    bulkBonusAutoStart: BulkDialogsProps["bulkBonusAutoStart"];
    setBulkBonusAutoStart: BulkDialogsProps["setBulkBonusAutoStart"];
    bulkBonusAutoEnd: BulkDialogsProps["bulkBonusAutoEnd"];
    setBulkBonusAutoEnd: BulkDialogsProps["setBulkBonusAutoEnd"];
    autoCalculateBonuses: BulkDialogsProps["autoCalculateBonuses"];
    bulkBonusAutoLoading: BulkDialogsProps["bulkBonusAutoLoading"];
    bulkBonusAutoPctLocationId: BulkDialogsProps["bulkBonusAutoPctLocationId"];
    setBulkBonusAutoPctLocationId: BulkDialogsProps["setBulkBonusAutoPctLocationId"];
    locations: BulkDialogsProps["locations"];
    allCompanyLocations: BulkDialogsProps["allCompanyLocations"];
    employeeStaff: BulkDialogsProps["employeeStaff"];
    pendingBonuses: BulkDialogsProps["pendingBonuses"];
    bulkBonusBreakdowns: BulkDialogsProps["bulkBonusBreakdowns"];
    bulkBonusAmounts: BulkDialogsProps["bulkBonusAmounts"];
    setBulkBonusAmounts: BulkDialogsProps["setBulkBonusAmounts"];
    handlePrintBulkBonus: BulkDialogsProps["handlePrintBulkBonus"];
    bulkBonusMutation: BulkDialogsProps["bulkBonusMutation"];
  }["locations"];
  allCompanyLocations: {
    formatAmount: ReturnType<typeof useCurrencyContext>["formatAmount"];
    bulkBonusDialogOpen: BulkDialogsProps["bulkBonusDialogOpen"];
    setBulkBonusStep: BulkDialogsProps["setBulkBonusStep"];
    setBulkBonusDialogOpen: BulkDialogsProps["setBulkBonusDialogOpen"];
    bulkBonusStep: BulkDialogsProps["bulkBonusStep"];
    bulkBonusDate: BulkDialogsProps["bulkBonusDate"];
    setBulkBonusDate: BulkDialogsProps["setBulkBonusDate"];
    bulkBonusNotes: BulkDialogsProps["bulkBonusNotes"];
    setBulkBonusNotes: BulkDialogsProps["setBulkBonusNotes"];
    bulkBonusAutoMonth: BulkDialogsProps["bulkBonusAutoMonth"];
    setBulkBonusAutoMonth: BulkDialogsProps["setBulkBonusAutoMonth"];
    bulkBonusAutoStart: BulkDialogsProps["bulkBonusAutoStart"];
    setBulkBonusAutoStart: BulkDialogsProps["setBulkBonusAutoStart"];
    bulkBonusAutoEnd: BulkDialogsProps["bulkBonusAutoEnd"];
    setBulkBonusAutoEnd: BulkDialogsProps["setBulkBonusAutoEnd"];
    autoCalculateBonuses: BulkDialogsProps["autoCalculateBonuses"];
    bulkBonusAutoLoading: BulkDialogsProps["bulkBonusAutoLoading"];
    bulkBonusAutoPctLocationId: BulkDialogsProps["bulkBonusAutoPctLocationId"];
    setBulkBonusAutoPctLocationId: BulkDialogsProps["setBulkBonusAutoPctLocationId"];
    locations: BulkDialogsProps["locations"];
    allCompanyLocations: BulkDialogsProps["allCompanyLocations"];
    employeeStaff: BulkDialogsProps["employeeStaff"];
    pendingBonuses: BulkDialogsProps["pendingBonuses"];
    bulkBonusBreakdowns: BulkDialogsProps["bulkBonusBreakdowns"];
    bulkBonusAmounts: BulkDialogsProps["bulkBonusAmounts"];
    setBulkBonusAmounts: BulkDialogsProps["setBulkBonusAmounts"];
    handlePrintBulkBonus: BulkDialogsProps["handlePrintBulkBonus"];
    bulkBonusMutation: BulkDialogsProps["bulkBonusMutation"];
  }["allCompanyLocations"];
}) {
  return (
    <div className="border rounded-md p-3 space-y-2 bg-muted/30">
      <p className="text-sm font-medium">Auto-Calculate from Saved Rates</p>
      <div className="flex flex-wrap gap-2 items-center">
        <Button
          type="button"
          size="sm"
          variant={bulkBonusAutoMonth === "thisMonth" ? "default" : "outline"}
          onClick={() => setBulkBonusAutoMonth("thisMonth")}
        >
          This Month
        </Button>
        <Button
          type="button"
          size="sm"
          variant={bulkBonusAutoMonth === "custom" ? "default" : "outline"}
          onClick={() => setBulkBonusAutoMonth("custom")}
        >
          Custom
        </Button>
        {bulkBonusAutoMonth === "custom" && (
          <>
            <Input
              type="date"
              className="h-8 w-36 text-sm"
              value={bulkBonusAutoStart}
              onChange={(e) => setBulkBonusAutoStart(e.target.value)}
            />
            <Input
              type="date"
              className="h-8 w-36 text-sm"
              value={bulkBonusAutoEnd}
              onChange={(e) => setBulkBonusAutoEnd(e.target.value)}
            />
          </>
        )}
        <Button
          type="button"
          size="sm"
          onClick={autoCalculateBonuses}
          disabled={bulkBonusAutoLoading}
          data-testid="button-auto-calculate-bonuses"
        >
          {bulkBonusAutoLoading ? (
            <Loader2 className="h-4 w-4 mr-1 animate-spin" />
          ) : (
            <RefreshCw className="h-4 w-4 mr-1" />
          )}
          Calculate All
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-muted-foreground whitespace-nowrap">Sales % location:</span>
        <Select value={bulkBonusAutoPctLocationId} onValueChange={setBulkBonusAutoPctLocationId}>
          <SelectTrigger className="h-7 text-xs w-44" data-testid="select-bulk-bonus-pct-location">
            <SelectValue placeholder="Select for % bonus" />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectLabel>This Company</SelectLabel>
              {locations.map((loc) => (
                // The company is part of the value so the sales total
                // is read from the company that actually sells at the
                // location, not from whoever owns the location row.
                <SelectItem key={loc.id} value={encodeLocationOption(loc.id, loc.companyId)}>
                  {loc.name}
                </SelectItem>
              ))}
            </SelectGroup>
            {allCompanyLocations.length > 0 && (
              <SelectGroup>
                <SelectLabel>Other Companies</SelectLabel>
                {allCompanyLocations.map((loc) => (
                  <SelectItem key={`oc-${loc.companyId}-${loc.id}`} value={encodeLocationOption(loc.id, loc.companyId)}>
                    {loc.name} ({loc.companyName})
                  </SelectItem>
                ))}
              </SelectGroup>
            )}
          </SelectContent>
        </Select>
        {bulkBonusAutoPctLocationId && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs"
            onClick={() => setBulkBonusAutoPctLocationId("")}
          >
            Clear
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        Per-unit bale rates use their configured locations. Sales % bonus uses the location selected above (leave blank
        to skip % calculation).
      </p>
    </div>
  );
}
