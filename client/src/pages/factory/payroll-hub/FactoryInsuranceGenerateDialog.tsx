// Extracted from ./FactoryInsurance.tsx
import type { Dispatch, SetStateAction } from "react";
import { z } from "zod";

import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormSelectField } from "@/components/form-dialog/FormDialogFields";
import { requiredChoice } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { formatDatePattern } from "@/lib/format/dates";
import { YEARS } from "../factoryinsurance/utils";
import type { useFactoryInsuranceState } from "./useFactoryInsuranceState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";

const periodSchema = z.object({ month: requiredChoice(), year: requiredChoice() });
const monthOptions = () =>
  Array.from({ length: 12 }, (_, i) => ({
    value: String(i + 1),
    label: formatDatePattern(new Date(2026, i, 1), "MMMM"),
  }));
const YEAR_OPTIONS = YEARS.map((y) => ({ value: String(y), label: String(y) }));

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
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  const form = useFormDialogForm(periodSchema, { month: String(genMonth), year: String(genYear) });
  return (
    <FormDialog
      open={showGenDialog}
      onOpenChange={(v) => !v && setShowGenDialog(false)}
      form={form}
      title={t("factory-payroll.generateInsuranceEntries")}
      description={t("factory-payroll.postsAJournalVoucher")}
      resetValues={() => ({ month: String(genMonth), year: String(genYear) })}
      // The mutation reads the period from the page state, which the selects keep in step.
      onSubmit={() => generateMutation.mutateAsync()}
      pending={generateMutation.isPending}
      submit={{
        label: t("factory-payroll.generate"),
        pendingLabel: t("factory-payroll.generate"),
        testId: "button-confirm-gen",
      }}
      confirmDiscard={false}
      otherErrors="caller"
      contentClassName="max-w-sm"
      cancel={{ testId: "button-cancel-gen" }}
    >
      <div className="grid grid-cols-2 gap-3">
        <FormSelectField
          control={form.control}
          name="month"
          label={t("factory-payroll.month")}
          testId="select-gen-month"
          options={monthOptions()}
          onValueChange={(v) => setGenMonth(parseInt(v))}
        />
        <FormSelectField
          control={form.control}
          name="year"
          label={t("factory-payroll.year")}
          testId="select-gen-year"
          options={YEAR_OPTIONS}
          onValueChange={(v) => setGenYear(parseInt(v))}
        />
      </div>
    </FormDialog>
  );
}
