// Extracted from ./FactoryWorkerAdvancesPanel.tsx
import { FactoryWorkerAdvancesPanelCardSection } from "./FactoryWorkerAdvancesPanelCardSection";
import type { CashAccount } from "@/pages/factory/factoryworkerdetail/types";
import type { useFactoryWorkerAdvancesPanelState } from "./useFactoryWorkerAdvancesPanelState";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";

export function FactoryWorkerAdvancesPanelSection2({
  advanceAmount,
  advanceCashAccountId,
  advanceDate,
  advanceNotes,
  advanceRepaymentType,
  canChangeExistingRecords,
  cashAccounts,
  createAdvanceMutation,
  expandedAdvanceId,
  formatDate,
  getEndOfMonth,
  setAdvanceAmount,
  setAdvanceCashAccountId,
  setAdvanceDate,
  setAdvanceNotes,
  setAdvanceRepaymentType,
  setBulkRepayCashAccountId,
  setBulkRepayDates,
  setBulkRepayOpen,
  setExpandedAdvanceId,
  setRepayAdvanceId,
  setRepayAmount,
  setRepayCashAccountId,
  setRepayDate,
  setRepayNotes,
  setShowAdvanceForm,
  showAdvanceForm,
  workerAdvances,
  wrapAdminAction,
}: {
  advanceAmount: string;
  advanceCashAccountId: string;
  advanceDate: string;
  advanceNotes: string;
  advanceRepaymentType: string;
  canChangeExistingRecords: boolean;
  cashAccounts: CashAccount[] | undefined;
  createAdvanceMutation: ReturnType<typeof useFactoryWorkerAdvancesPanelState>["createAdvanceMutation"];
  expandedAdvanceId: number | null;
  formatDate: (val: string | Date | null | undefined) => string;
  getEndOfMonth: (dateStr: string) => string;
  setAdvanceAmount: Dispatch<SetStateAction<string>>;
  setAdvanceCashAccountId: Dispatch<SetStateAction<string>>;
  setAdvanceDate: Dispatch<SetStateAction<string>>;
  setAdvanceNotes: Dispatch<SetStateAction<string>>;
  setAdvanceRepaymentType: Dispatch<SetStateAction<string>>;
  setBulkRepayCashAccountId: Dispatch<SetStateAction<string>>;
  setBulkRepayDates: Dispatch<SetStateAction<Record<number, string>>>;
  setBulkRepayOpen: Dispatch<SetStateAction<boolean>>;
  setExpandedAdvanceId: Dispatch<SetStateAction<number | null>>;
  setRepayAdvanceId: Dispatch<SetStateAction<number | null>>;
  setRepayAmount: Dispatch<SetStateAction<string>>;
  setRepayCashAccountId: Dispatch<SetStateAction<string>>;
  setRepayDate: Dispatch<SetStateAction<string>>;
  setRepayNotes: Dispatch<SetStateAction<string>>;
  setShowAdvanceForm: Dispatch<SetStateAction<boolean>>;
  showAdvanceForm: boolean;
  workerAdvances: ReturnType<typeof useFactoryWorkerAdvancesPanelState>["workerAdvances"];
  wrapAdminAction: (fn: () => void, label?: string) => void;
}) {
  return (
    <FactoryWorkerAdvancesPanelCardSection
      advanceAmount={advanceAmount}
      advanceCashAccountId={advanceCashAccountId}
      advanceDate={advanceDate}
      advanceNotes={advanceNotes}
      advanceRepaymentType={advanceRepaymentType}
      canChangeExistingRecords={canChangeExistingRecords}
      cashAccounts={cashAccounts}
      createAdvanceMutation={createAdvanceMutation}
      expandedAdvanceId={expandedAdvanceId}
      formatDate={formatDate}
      getEndOfMonth={getEndOfMonth}
      setAdvanceAmount={setAdvanceAmount}
      setAdvanceCashAccountId={setAdvanceCashAccountId}
      setAdvanceDate={setAdvanceDate}
      setAdvanceNotes={setAdvanceNotes}
      setAdvanceRepaymentType={setAdvanceRepaymentType}
      setBulkRepayCashAccountId={setBulkRepayCashAccountId}
      setBulkRepayDates={setBulkRepayDates}
      setBulkRepayOpen={setBulkRepayOpen}
      setExpandedAdvanceId={setExpandedAdvanceId}
      setRepayAdvanceId={setRepayAdvanceId}
      setRepayAmount={setRepayAmount}
      setRepayCashAccountId={setRepayCashAccountId}
      setRepayDate={setRepayDate}
      setRepayNotes={setRepayNotes}
      setShowAdvanceForm={setShowAdvanceForm}
      showAdvanceForm={showAdvanceForm}
      workerAdvances={workerAdvances}
      wrapAdminAction={wrapAdminAction}
    />
  );
}
