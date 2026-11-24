// Extracted from ./FactoryInsurance.tsx
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { MONTHS, YEARS } from "./factoryinsurance/utils";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { useFactoryInsuranceState } from "./useFactoryInsuranceState";

export function FactoryInsuranceGenerateDialog({
  showGenDialog,
  setShowGenDialog,
  genMonth,
  setGenMonth,
  genYear,
  setGenYear,
  generateMutation,
}: {
  showGenDialog: boolean;
  setShowGenDialog: Dispatch<SetStateAction<boolean>>;
  genMonth: number;
  setGenMonth: Dispatch<SetStateAction<number>>;
  genYear: number;
  setGenYear: Dispatch<SetStateAction<number>>;
  generateMutation: ReturnType<typeof useFactoryInsuranceState>["generateMutation"];
}) {
  return (
    <Dialog open={showGenDialog} onOpenChange={(v) => !v && setShowGenDialog(false)}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Generate Insurance Entries</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Posts a journal voucher for all active members: Dr Insurance Expense / Cr each member's personal account.
            Members whose start date falls within the month are prorated.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Month</Label>
              <Select value={String(genMonth)} onValueChange={(v) => setGenMonth(parseInt(v))}>
                <SelectTrigger data-testid="select-gen-month">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MONTHS.map((m, i) => (
                    <SelectItem key={i + 1} value={String(i + 1)}>
                      {m}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Year</Label>
              <Select value={String(genYear)} onValueChange={(v) => setGenYear(parseInt(v))}>
                <SelectTrigger data-testid="select-gen-year">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {YEARS.map((y) => (
                    <SelectItem key={y} value={String(y)}>
                      {y}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setShowGenDialog(false)} data-testid="button-cancel-gen">
            Cancel
          </Button>
          <Button
            onClick={() => generateMutation.mutate()}
            disabled={generateMutation.isPending}
            data-testid="button-confirm-gen"
          >
            {generateMutation.isPending && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}
            Generate
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
