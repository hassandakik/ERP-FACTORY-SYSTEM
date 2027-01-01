import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useSaveAction } from "@/hooks/use-save-action";
import { AlertTriangle, Trash2 } from "lucide-react";
import { z } from "zod";
import { apiRequest } from "@/lib/queryClient";
import { refreshLists } from "@/lib/refreshGroups";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";

const CONFIRMATION = "CLEAR ALL INSURANCE";
const clearSchema = z.object({ confirmation: z.string() });

interface InsuranceClearDialogProps {
  open: boolean;
  companyName?: string;
  onClose: () => void;
}

export function InsuranceClearDialog({ open, companyName, onClose }: InsuranceClearDialogProps) {
  const { t, tNode } = useModuleTranslation(factoryStaffCatalog);
  const recordChanges = useExistingRecordChangeAccess();
  const form = useFormDialogForm(clearSchema, { confirmation: "" });
  const confirmation = form.watch("confirmation");

  const clearMutation = useSaveAction({
    mutationFn: async (typed: string) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const response = await apiRequest("POST", "/api/insurance/admin/clear-all", { confirmation: typed });
      return response.json();
    },
    success: (result) => ({
      title: t("factory-staff.insuranceRecordsCleared"),
      description: t("factory-staff.memberSVoucherS", {
        membersDeleted: String(result.membersDeleted),
        vouchersDeleted: String(result.vouchersDeleted),
        ledgerAccountsArchived: String(result.ledgerAccountsArchived),
      }),
    }),
    onSaved: () => {
      refreshLists([{}]);
      onClose();
    },
    errorTitle: t("factory-staff.clearFailed"),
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
          {t("factory-staff.clearAllInsuranceRecords")}
        </span>
      }
      onSubmit={(values) => clearMutation.mutateAsync(values.confirmation)}
      pending={clearMutation.isPending}
      submit={{
        disabled: confirmation !== CONFIRMATION,
        hidden: !recordChanges.allowed,
        variant: "destructive",
        label: t("factory-staff.deleteAllInsuranceData"),
        testId: "button-confirm-clear-insurance",
      }}
      otherErrors="caller"
      contentClassName="max-w-md"
    >
      <Alert variant="destructive">
        <AlertTriangle className="h-4 w-4" />
        <AlertTitle>{t("factory-staff.thisPermanentlyDeletesAccounti")}</AlertTitle>
        <ForThisRemovesAllAlert companyName={companyName} />
      </Alert>
      <FormTextField
        control={form.control}
        name="confirmation"
        label={
          <>
            {tNode("factory-staff.typeToContinue", {
              CONFIRMATION: <span className="font-mono font-semibold">{CONFIRMATION}</span>,
            })}
          </>
        }
        testId="input-clear-insurance-confirmation"
        inputProps={{ autoComplete: "off" }}
      />
    </FormDialog>
  );
}

function ForThisRemovesAllAlert({ companyName }: { companyName: InsuranceClearDialogProps["companyName"] }) {
  const { t, tNode } = useModuleTranslation(factoryStaffCatalog);
  return (
    <AlertDescription>
      {tNode("factory-staff.forThisRemovesAll", {
        companyName: companyName || t("factory-staff.theSelectedCompany"),
      })}
    </AlertDescription>
  );
}
