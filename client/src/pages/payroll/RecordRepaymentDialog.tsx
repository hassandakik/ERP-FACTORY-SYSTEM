// Extracted from ./AdvancesTab.tsx
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Loader2 } from "lucide-react";
import { type SalaryAdvance } from "./payrollSchemas";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { useAdvancesTabState } from "./useAdvancesTabState";
import type { UseMutationResult } from "@tanstack/react-query";

export function RecordRepaymentDialog({
  deductionDialogOpen,
  setDeductionDialogOpen,
  selectedAdvance,
  deductionForm,
  deductionMutation,
}: {
  deductionDialogOpen: boolean;
  setDeductionDialogOpen: Dispatch<SetStateAction<boolean>>;
  selectedAdvance: SalaryAdvance | null;
  deductionForm: ReturnType<typeof useAdvancesTabState>["deductionForm"];
  deductionMutation: UseMutationResult<Response, Error, { deductionAmount: string; payrollMonth: string }, unknown>;
}) {
  return (
    <Dialog open={deductionDialogOpen} onOpenChange={setDeductionDialogOpen}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Record Repayment</DialogTitle>
          <DialogDescription>Manually record a repayment for {selectedAdvance?.employeeName}.</DialogDescription>
        </DialogHeader>
        <Form {...deductionForm}>
          <form onSubmit={deductionForm.handleSubmit((data) => deductionMutation.mutate(data))} className="space-y-4">
            <FormField
              control={deductionForm.control}
              name="deductionAmount"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Repayment Amount</FormLabel>
                  <FormControl>
                    <NumericInput step="0.01" {...field} data-testid="input-repayment-amount" />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={deductionForm.control}
              name="payrollMonth"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Reference Month (YYYY-MM)</FormLabel>
                  <FormControl>
                    <Input type="month" {...field} data-testid="input-repayment-month" />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <Button
              type="submit"
              className="w-full"
              disabled={deductionMutation.isPending}
              data-testid="button-save-repayment"
            >
              {deductionMutation.isPending && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
              Submit Repayment
            </Button>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
