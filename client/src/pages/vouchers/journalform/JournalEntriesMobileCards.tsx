// Extracted from ./JournalEntriesEditor.tsx to keep that module under the source-size cap.
import { balanceAfterLine } from "../voucherMoney";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { JournalTypeSelect } from "./JournalTypeSelect";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { cn } from "@/lib/utils";
import { journalAccountInput, type JournalLinesProps } from "./journalEntryInputs";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";

export function JournalEntriesMobileCards({ model, scheduleAccountBlur }: JournalLinesProps) {
  const {
    activeJournalRow,
    appendJournal,
    money,
    filteredJournalAccounts,
    formatAmount,
    getAccountBalance,
    handleJournalAccountSelect,
    handleJournalTypeChange,
    journalAccountSearchTerm,
    journalEntries,
    journalFields,
    journalForm,
    removeJournal,
    setAccountPickersNeeded,
    setActiveJournalRow,
    setJournalAccountHighlightedIndex,
    setJournalAccountSearchTerm,
    setShowAccountSidebar,
    totalCredit,
    totalDebit,
  } = model;
  const { t, tNode } = useModuleTranslation(vouchersCatalog);
  return (
    <div className="sm:hidden space-y-2">
      {journalFields.map((field, index) => {
        const entry = journalEntries[index];
        const currentBalance = entry?.accountId > 0 ? getAccountBalance(entry.accountType, entry.accountId) : 0;
        const projectedBalance = balanceAfterLine(currentBalance, entry, money);
        return (
          <div
            key={field.id}
            className="border rounded-md p-3 space-y-2 bg-card"
            data-testid={`journal-entry-card-${index}`}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted-foreground">
                {tNode("vouchers.entry2", { value: index + 1 })}
              </p>
              {journalFields.length > 1 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => removeJournal(index)}
                  data-testid={`button-journal-remove-mobile-${index}`}
                  className="-my-2 -me-2 shrink-0"
                  aria-label={t("vouchers.removeEntry", { value: String(index + 1) })}
                >
                  <X className="h-4 w-4" />
                </Button>
              )}
            </div>
            <div className="flex items-start gap-2">
              <FormField
                control={journalForm.control}
                name={`entries.${index}.type`}
                render={({ field: typeField }) => (
                  <FormItem className="shrink-0">
                    <JournalTypeSelect
                      value={typeField.value}
                      onChange={(type) => handleJournalTypeChange(index, type)}
                      line={index + 1}
                      testId={`input-journal-type-mobile-${index}`}
                      className="w-16 text-center font-medium"
                    />
                  </FormItem>
                )}
              />
              <div className="flex-1 min-w-0">
                <Input
                  {...journalAccountInput(entry, activeJournalRow === index, journalAccountSearchTerm)}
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
                  placeholder={t("vouchers.typeToSearchAccount")}
                  data-testid={`input-journal-account-mobile-${index}`}
                  className="text-sm"
                />
                {activeJournalRow === index && filteredJournalAccounts.length > 0 && (
                  <div className="mt-1 border rounded-md bg-popover shadow-md max-h-44 overflow-y-auto z-20 relative">
                    {filteredJournalAccounts.slice(0, 10).map((account) => (
                      <button
                        key={`${account.type}-${account.id}`}
                        type="button"
                        className="w-full text-start px-3 py-2.5 text-sm hover-elevate border-b last:border-b-0"
                        onMouseDown={(event) => {
                          event.preventDefault();
                          handleJournalAccountSelect(account);
                          setShowAccountSidebar(false);
                        }}
                      >
                        <div className="font-medium truncate">{account.name}</div>
                      </button>
                    ))}
                  </div>
                )}
                {entry?.accountId > 0 && Number.isFinite(projectedBalance) && (
                  <div className="text-xs text-muted-foreground ps-1 mt-0.5">
                    {tNode("vouchers.newBal", {
                      abs: (
                        <span
                          className={cn(
                            "font-mono",
                            projectedBalance >= 0 ? "text-success-soft-foreground" : "text-destructive-soft-foreground"
                          )}
                        >
                          {formatAmount(Math.abs(projectedBalance))}{" "}
                          {projectedBalance >= 0 ? t("vouchers.dr") : t("vouchers.cr")}
                        </span>
                      ),
                    })}
                  </div>
                )}
              </div>
            </div>

            <FormField
              control={journalForm.control}
              name={`entries.${index}.amount`}
              render={({ field: amountField }) => (
                <FormItem>
                  <div className="flex items-center gap-3">
                    <FormLabel className="text-xs text-muted-foreground w-14 shrink-0">
                      {t("vouchers.amount")}
                    </FormLabel>
                    <FormControl>
                      <NumericInput
                        {...amountField}
                        step="0.01"
                        min="0"
                        placeholder="0.00"
                        className="font-mono text-end"
                        data-testid={`input-journal-amount-mobile-${index}`}
                      />
                    </FormControl>
                  </div>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={journalForm.control}
              name={`entries.${index}.narration`}
              render={({ field: narrationField }) => (
                <FormItem>
                  <div className="flex items-center gap-3">
                    <FormLabel className="text-xs text-muted-foreground w-14 shrink-0">
                      {t("vouchers.narration2")}
                    </FormLabel>
                    <FormControl>
                      <Input
                        {...narrationField}
                        value={narrationField.value ?? ""}
                        placeholder={t("vouchers.optionalNoteForThis")}
                        className="text-sm"
                        data-testid={`input-journal-narration-mobile-${index}`}
                      />
                    </FormControl>
                  </div>
                </FormItem>
              )}
            />
          </div>
        );
      })}

      <div className="flex items-center justify-between pt-1 px-0.5">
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
          data-testid="button-journal-add-row-mobile"
        >
          <Plus className="h-4 w-4 me-2" />
          {t("vouchers.addRow")}
        </Button>
        <div className="text-end text-xs space-y-0.5">
          <div className="text-muted-foreground">
            {tNode("vouchers.drCr", { totalDebit: money.format(totalDebit), totalCredit: money.format(totalCredit) })}
          </div>
        </div>
      </div>
      {Math.abs(totalDebit - totalCredit) > 0.01 && (
        <div className="text-center text-sm text-destructive p-2 bg-destructive/10 rounded-md">
          {tNode("vouchers.drCrMismatch", { abs: money.format(Math.abs(totalDebit - totalCredit)) })}
        </div>
      )}
    </div>
  );
}
