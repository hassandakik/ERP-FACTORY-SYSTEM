// Extracted from ./JournalEntriesEditor.tsx to keep that module under the source-size cap.
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormControl, FormField, FormItem, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { cn } from "@/lib/utils";
import { focusInput, useJournalEntriesEditorState } from "./useJournalEntriesEditorState";
import { JournalEntryRowInputs } from "./JournalEntryRowInputs";
import { JournalEntriesTableHead } from "./JournalEntriesTableHead";

export function JournalEntriesEditorSection({
  activeJournalRow,
  appendJournal,
  convertToUSD,
  filteredJournalAccounts,
  formatAmount,
  getAccountBalance,
  handleJournalAccountSelect,
  handleJournalKeyDown,
  handleJournalTypeChange,
  journalAccountHighlightedIndex,
  journalAccountSearchTerm,
  journalEntries,
  journalFields,
  journalForm,
  model,
  removeJournal,
  scheduleAccountBlur,
  selectedCurrency,
  setAccountPickersNeeded,
  setActiveJournalRow,
  setJournalAccountHighlightedIndex,
  setJournalAccountSearchTerm,
  setShowAccountSidebar,
}: Pick<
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
>) {
  // An amount typed in the display currency is stored in USD once the cell is left.
  const storeAmountInUsd = (index: number, typed: string) => {
    const value = Number(typed);
    if (!isNaN(value) && value > 0 && selectedCurrency !== "USD") {
      journalForm.setValue(`entries.${index}.amount`, convertToUSD(value).toFixed(2));
    }
  };
  return (
    <div className="voucher-journal-table hidden sm:block border rounded-xl overflow-hidden overflow-x-auto">
      <table className="w-full min-w-[500px]">
        <JournalEntriesTableHead />
        <tbody>
          {journalFields.map((field, index) => {
            const entry = journalEntries[index];
            const currentBalance = entry?.accountId > 0 ? getAccountBalance(entry.accountType, entry.accountId) : 0;
            const entryAmount = parseFloat(entry?.amount || "0");
            const displayBalance = entry?.type === "DR" ? currentBalance + entryAmount : currentBalance - entryAmount;
            return (
              <tr key={field.id} className="border-t hover:bg-muted/20 transition-colors">
                <JournalEntryRowInputs
                  journalForm={journalForm}
                  index={index}
                  handleJournalTypeChange={handleJournalTypeChange}
                  journalFields={journalFields}
                />

                <td className="p-2">
                  <FormField
                    control={journalForm.control}
                    name={`entries.${index}.accountId`}
                    render={() => (
                      <FormItem>
                        <FormControl>
                          <div className="space-y-1">
                            <Input
                              data-voucher-account={`${entry?.accountType ?? ""}:${entry?.accountId ?? 0}`}
                              value={activeJournalRow === index ? journalAccountSearchTerm : entry?.accountName || ""}
                              onChange={(event) => {
                                setJournalAccountSearchTerm(event.target.value);
                                setJournalAccountHighlightedIndex(0);
                              }}
                              onFocus={() => {
                                setAccountPickersNeeded(true);
                                setActiveJournalRow(index);
                                setShowAccountSidebar(true);
                                setJournalAccountSearchTerm("");
                              }}
                              onBlur={() => scheduleAccountBlur(index)}
                              placeholder="Type to search..."
                              data-testid={`input-journal-account-${index}`}
                              onKeyDown={(event) => {
                                if (model.showAccountSidebar) {
                                  if (event.key === "ArrowUp") {
                                    event.preventDefault();
                                    setJournalAccountHighlightedIndex((previous) =>
                                      previous > 0 ? previous - 1 : Math.max(0, filteredJournalAccounts.length - 1)
                                    );
                                    return;
                                  }
                                  if (event.key === "ArrowDown") {
                                    event.preventDefault();
                                    setJournalAccountHighlightedIndex((previous) =>
                                      previous < filteredJournalAccounts.length - 1 ? previous + 1 : 0
                                    );
                                    return;
                                  }
                                  if (event.key === "Enter") {
                                    event.preventDefault();
                                    event.stopPropagation();
                                    const selected = filteredJournalAccounts[journalAccountHighlightedIndex];
                                    if (selected) {
                                      handleJournalAccountSelect(selected);
                                      setShowAccountSidebar(false);
                                    }
                                    return;
                                  }
                                }
                                if (event.key === "Tab" && !event.shiftKey) {
                                  event.preventDefault();
                                  focusInput(`[data-testid="input-journal-amount-${index}"]`, true);
                                } else if (event.key === "ArrowUp" && index > 0) {
                                  event.preventDefault();
                                  focusInput(`[data-testid="input-journal-account-${index - 1}"]`);
                                } else if (event.key === "ArrowDown" && index < journalFields.length - 1) {
                                  event.preventDefault();
                                  focusInput(`[data-testid="input-journal-account-${index + 1}"]`);
                                } else if (event.key === "ArrowRight") {
                                  event.preventDefault();
                                  focusInput(`[data-testid="input-journal-amount-${index}"]`, true);
                                } else if (event.key === "ArrowLeft") {
                                  event.preventDefault();
                                  focusInput(`[data-testid="input-journal-type-${index}"]`);
                                }
                              }}
                            />
                            {entry?.accountId > 0 && (
                              <div className="text-xs text-muted-foreground ps-1">
                                New Bal:{" "}
                                <span
                                  className={cn(
                                    "font-mono",
                                    displayBalance >= 0
                                      ? "text-success-soft-foreground"
                                      : "text-destructive-soft-foreground"
                                  )}
                                >
                                  {formatAmount(Math.abs(displayBalance))} {displayBalance >= 0 ? "Dr" : "Cr"}
                                </span>
                              </div>
                            )}
                          </div>
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </td>

                <td className="p-2">
                  <FormField
                    control={journalForm.control}
                    name={`entries.${index}.amount`}
                    render={({ field: amountField }) => (
                      <FormItem>
                        <FormControl>
                          <NumericInput
                            {...amountField}
                            step="0.01"
                            min="0"
                            placeholder="0.00"
                            className="font-mono text-end"
                            aria-label={`Amount, line ${index + 1}`}
                            data-testid={`input-journal-amount-${index}`}
                            onKeyDown={(event) => handleJournalKeyDown(event, index, "amount")}
                            onBlur={(event) => storeAmountInUsd(index, event.target.value)}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </td>

                <td className="p-2">
                  <FormField
                    control={journalForm.control}
                    name={`entries.${index}.narration`}
                    render={({ field: narrationField }) => (
                      <FormItem>
                        <FormControl>
                          <Input
                            {...narrationField}
                            value={narrationField.value ?? ""}
                            placeholder="Optional note…"
                            className="text-sm h-8"
                            aria-label={`Narration, line ${index + 1}`}
                            data-testid={`input-journal-narration-${index}`}
                          />
                        </FormControl>
                      </FormItem>
                    )}
                  />
                </td>
                <td className="p-2">
                  {journalFields.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => removeJournal(index)}
                      aria-label={`Remove line ${index + 1}`}
                      data-testid={`button-journal-remove-${index}`}
                    >
                      <X className="h-4 w-4 text-muted-foreground" />
                    </Button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot className="bg-muted/40 border-t">
          <tr>
            <td colSpan={5} className="px-3 py-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  appendJournal({
                    type: "DR",
                    accountType: "ledger",
                    accountId: 0,
                    accountName: "",
                    amount: "",
                    narration: "",
                  })
                }
                data-testid="button-journal-add-row"
              >
                <Plus className="h-4 w-4 me-2" />
                Add Row
              </Button>
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
