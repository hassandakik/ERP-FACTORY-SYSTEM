// Extracted from ./CashBankReconciliation.tsx
import { CashBankReconciliationCardSection } from "./CashBankReconciliationCardSection";
import type { UseMutationResult } from "@tanstack/react-query";
import type { Preview } from "@/pages/cash-bank-reconciliation/CashBankReconciliationTypes";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";

export function CashBankReconciliationImportCard({
  busy,
  file,
  form,
  importMutation,
  preview,
  previewMutation,
  setFile,
  setForm,
  setPreview,
}: {
  busy: boolean;
  file: File | null;
  form: { currency: string; periodStart: string; periodEnd: string; openingBalance: string; closingBalance: string };
  importMutation: UseMutationResult<{ statementId: number }, Error, void, unknown>;
  preview: Preview | null;
  previewMutation: UseMutationResult<Preview, Error, void, unknown>;
  setFile: Dispatch<SetStateAction<File | null>>;
  setForm: Dispatch<
    SetStateAction<{
      currency: string;
      periodStart: string;
      periodEnd: string;
      openingBalance: string;
      closingBalance: string;
    }>
  >;
  setPreview: Dispatch<SetStateAction<Preview | null>>;
}) {
  return (
    <CashBankReconciliationCardSection
      busy={busy}
      file={file}
      form={form}
      importMutation={importMutation}
      preview={preview}
      previewMutation={previewMutation}
      setFile={setFile}
      setForm={setForm}
      setPreview={setPreview}
    />
  );
}
