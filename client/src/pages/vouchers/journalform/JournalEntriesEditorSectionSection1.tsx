// Extracted from ./JournalEntriesEditorSection.tsx
import { FormControl, FormField, FormItem, FormMessage } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { focusInput, useJournalEntriesEditorState } from "./useJournalEntriesEditorState";

export function JournalEntriesEditorSectionSection1({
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
            <Select
              value={typeField.value}
              onValueChange={(value) => {
                if (value === "DR" || value === "CR") handleJournalTypeChange(index, value);
              }}
            >
              <FormControl>
                <SelectTrigger
                  className={cn(
                    "w-20 text-center font-semibold border",
                    typeField.value === "DR"
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300 dark:border-emerald-800"
                      : "bg-red-50 text-red-700 border-red-200 dark:bg-red-900/30 dark:text-red-300 dark:border-red-800"
                  )}
                  data-testid={`input-journal-type-${index}`}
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
                >
                  <SelectValue placeholder="DR" />
                </SelectTrigger>
              </FormControl>
              <SelectContent>
                <SelectItem value="DR">DR</SelectItem>
                <SelectItem value="CR">CR</SelectItem>
              </SelectContent>
            </Select>
            <FormMessage />
          </FormItem>
        )}
      />
    </td>
  );
}
