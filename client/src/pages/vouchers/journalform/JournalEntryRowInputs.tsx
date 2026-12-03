// Extracted from ./JournalEntriesEditorSection.tsx
import { FormField, FormItem, FormMessage } from "@/components/ui/form";
import { cn } from "@/lib/utils";
import { focusInput, useJournalEntriesEditorState } from "./useJournalEntriesEditorState";
import { JournalTypeSelect, journalTypeToneClass } from "./JournalTypeSelect";

export function JournalEntryRowInputs({
  journalForm,
  index,
  handleJournalTypeChange,
  journalFields,
}: {
  journalForm: Pick<
    ReturnType<typeof useJournalEntriesEditorState>,
    | "activeJournalRow"
    | "appendJournal"
    | "convertToUSD"
    | "filteredJournalAccounts"
    | "formatAmount"
    | "getAccountBalance"
    | "handleJournalAccountSelect"
    | "handleJournalKeyDown"
    | "handleJournalTypeChange"
    | "journalAccountHighlightedIndex"
    | "journalAccountSearchTerm"
    | "journalEntries"
    | "journalFields"
    | "journalForm"
    | "model"
    | "removeJournal"
    | "scheduleAccountBlur"
    | "selectedCurrency"
    | "setAccountPickersNeeded"
    | "setActiveJournalRow"
    | "setJournalAccountHighlightedIndex"
    | "setJournalAccountSearchTerm"
    | "setShowAccountSidebar"
  >["journalForm"];
  index: number;
  handleJournalTypeChange: (index: number, newType: "DR" | "CR") => void;
  journalFields: Pick<
    ReturnType<typeof useJournalEntriesEditorState>,
    | "activeJournalRow"
    | "appendJournal"
    | "convertToUSD"
    | "filteredJournalAccounts"
    | "formatAmount"
    | "getAccountBalance"
    | "handleJournalAccountSelect"
    | "handleJournalKeyDown"
    | "handleJournalTypeChange"
    | "journalAccountHighlightedIndex"
    | "journalAccountSearchTerm"
    | "journalEntries"
    | "journalFields"
    | "journalForm"
    | "model"
    | "removeJournal"
    | "scheduleAccountBlur"
    | "selectedCurrency"
    | "setAccountPickersNeeded"
    | "setActiveJournalRow"
    | "setJournalAccountHighlightedIndex"
    | "setJournalAccountSearchTerm"
    | "setShowAccountSidebar"
  >["journalFields"];
}) {
  return (
    <td className="p-2">
      <FormField
        control={journalForm.control}
        name={`entries.${index}.type`}
        render={({ field: typeField }) => (
          <FormItem>
            <JournalTypeSelect
              value={typeField.value}
              onChange={(type) => handleJournalTypeChange(index, type)}
              line={index + 1}
              testId={`input-journal-type-${index}`}
              className={cn("w-20 text-center font-semibold border", journalTypeToneClass(typeField.value))}
              onKeyDown={(event) => {
                if ((event.key === "Tab" && !event.shiftKey) || event.key === "ArrowRight") {
                  event.preventDefault();
                  focusInput(`[data-testid="input-journal-account-${index}"]`);
                } else if (event.key === "ArrowLeft") {
                  event.preventDefault();
                  focusInput(`[data-testid="input-journal-amount-${index}"]`, true);
                } else if (event.key === "ArrowUp" && index > 0) {
                  event.preventDefault();
                  focusInput(`[data-testid="input-journal-type-${index - 1}"]`);
                } else if (event.key === "ArrowDown" && index < journalFields.length - 1) {
                  event.preventDefault();
                  focusInput(`[data-testid="input-journal-type-${index + 1}"]`);
                }
              }}
            />
            <FormMessage />
          </FormItem>
        )}
      />
    </td>
  );
}
