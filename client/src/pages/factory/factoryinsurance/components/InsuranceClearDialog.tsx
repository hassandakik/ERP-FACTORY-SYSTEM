import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useMutation } from "@tanstack/react-query";
import { AlertTriangle, Trash2 } from "lucide-react";
import { z } from "zod";
import type { ClientErrorLike } from "@/lib/clientError";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";

const CONFIRMATION = "CLEAR ALL INSURANCE";
const clearSchema = z.object({ confirmation: z.string() });

interface InsuranceClearDialogProps {
  open: boolean;
  companyName?: string;
  onClose: () => void;
}

export function InsuranceClearDialog({ open, companyName, onClose }: InsuranceClearDialogProps) {
  const { toast } = useToast();
  const recordChanges = useExistingRecordChangeAccess();
  const form = useFormDialogForm(clearSchema, { confirmation: "" });
  const confirmation = form.watch("confirmation");

  const clearMutation = useMutation({
    mutationFn: async (typed: string) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const response = await apiRequest("POST", "/api/insurance/admin/clear-all", { confirmation: typed });
      return response.json();
    },
    onSuccess: (result) => {
      void queryClient.invalidateQueries();
      toast({
        title: "Insurance records cleared",
        description: `${result.membersDeleted} member(s), ${result.vouchersDeleted} voucher(s), and ${result.ledgerAccountsArchived} Insurance account(s) removed.`,
      });
      onClose();
    },
    onError: (error: ClientErrorLike) =>
      toast({ title: "Clear failed", description: error.message, variant: "destructive" }),
  });

  return (
    <FormDialog
      open={open}
      onOpenChange={(value) => !value && onClose()}
      form={form}
      // Typing the phrase is the confirmation; abandoning it needs no second prompt.
      confirmDiscard={false}
      title={
        <span className="flex items-center gap-2 text-destructive">
          <Trash2 className="h-5 w-5" />
          Clear All Insurance Records
        </span>
      }
      onSubmit={(values) => clearMutation.mutateAsync(values.confirmation)}
      pending={clearMutation.isPending}
      submitDisabled={confirmation !== CONFIRMATION}
      hideSubmit={!recordChanges.allowed}
      submitVariant="destructive"
      submitLabel="Delete All Insurance Data"
      otherErrors="caller"
      contentClassName="max-w-md"
      submitTestId="button-confirm-clear-insurance"
    >
      <Alert variant="destructive">
        <AlertTriangle className="h-4 w-4" />
        <AlertTitle>This permanently deletes accounting history</AlertTitle>
        <AlertDescription>
          For {companyName || "the selected company"}, this removes all Insurance members, monthly imported amounts,
          Insurance vouchers and voucher entries, and archives the Insurance ledger accounts. Other modules and
          unrelated vouchers are not touched.
        </AlertDescription>
      </Alert>
      <FormTextField
        control={form.control}
        name="confirmation"
        label={
          <>
            Type <span className="font-mono font-semibold">{CONFIRMATION}</span> to continue
          </>
        }
        testId="input-clear-insurance-confirmation"
        inputProps={{ autoComplete: "off" }}
      />
    </FormDialog>
  );
}
