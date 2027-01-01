// Extracted from ./JournalEntriesEditor.tsx to keep that module under the source-size cap.
import { JournalBalance } from "./JournalBalance";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { TableCell, TableRow } from "@/components/ui/table";
import { FormControl, FormField, FormItem, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { focusInput, journalAccountInput, type JournalLinesProps } from "./journalEntryInputs";
import { JournalEntryRowInputs } from "./JournalEntryRowInputs";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";

const HEADING = "px-3 sm:px-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide";

export function JournalEntriesEditorSection({ model, scheduleAccountBlur }: JournalLinesProps) {
  const {
    activeJournalRow,
    appendJournal,
    filteredJournalAccounts,
    formatAmount,
    handleJournalAccountSelect,
    handleJournalTypeChange,
    journalAccountHighlightedIndex,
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
  } = model;
  const { t, tNode } = useModuleTranslation(vouchersCatalog);
  const renderAccount = (index: number) => {
    const entry = journalEntries[index];
    const newBalance = model.journalBalances.getNewBalance(entry);
    return (
      <FormField
        control={journalForm.control}
        name={`entries.${index}.accountId`}
        render={() => (
          <FormItem>
            <FormControl>
              <div className="space-y-1">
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
                  placeholder={t("vouchers.typeToSearch")}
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
                    const applyEventKeyArrowRight = () => {
                      if (event.key === "ArrowRight" || (event.key === "Tab" && !event.shiftKey)) {
                        event.preventDefault();
                        focusInput(`[data-testid="input-journal-amount-${index}"]`, true);
                      } else if (event.key === "ArrowUp" && index > 0) {
                        event.preventDefault();
                        focusInput(`[data-testid="input-journal-account-${index - 1}"]`);
                      } else if (event.key === "ArrowDown" && index < journalFields.length - 1) {
                        event.preventDefault();
                        focusInput(`[data-testid="input-journal-account-${index + 1}"]`);
                      } else if (event.key === "ArrowLeft") {
                        event.preventDefault();
                        focusInput(`[data-testid="input-journal-type-${index}"]`);
                      }
                    };
                    applyEventKeyArrowRight();
                  }}
                />
                {newBalance !== undefined && (
                  <div className="text-xs text-muted-foreground ps-1">
                    {tNode("vouchers.newBal", {
                      abs: <JournalBalance balance={newBalance} formatAmount={formatAmount} />,
                    })}
                  </div>
                )}
              </div>
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
    );
  };
  const columns: DataTableColumn<(typeof journalFields)[number]>[] = [
    {
      id: "type",
      header: "DR/CR",
      headerClassName: `${HEADING} w-[10%]`,
      cell: (_field, index) => (
        <JournalEntryRowInputs
          journalForm={journalForm}
          index={index}
          handleJournalTypeChange={handleJournalTypeChange}
          journalFields={journalFields}
        />
      ),
    },
    {
      id: "account",
      header: t("vouchers.account"),
      headerClassName: `${HEADING} w-[35%]`,
      cell: (_field, index) => renderAccount(index),
    },
    {
      id: "amount",
      header: t("vouchers.amount"),
      headerClassName: `${HEADING} text-end w-[20%]`,
      cell: (_field, index) => <AmountField index={index} model={model} />,
    },
    {
      id: "narration",
      header: t("vouchers.narration2"),
      headerClassName: `${HEADING} w-[28%]`,
      cell: (_field, index) => <NarrationField index={index} model={model} />,
    },
    {
      id: "remove",
      header: "",
      label: t("vouchers.remove2"),
      headerClassName: "w-[7%]",
      cell: (_field, index) =>
        journalFields.length > 1 && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => removeJournal(index)}
            aria-label={t("vouchers.removeLine", { value: String(index + 1) })}
            data-testid={`button-journal-remove-${index}`}
          >
            <X className="h-4 w-4 text-muted-foreground" />
          </Button>
        ),
    },
  ];
  return (
    <div className="voucher-journal-table hidden sm:block border rounded-xl overflow-hidden overflow-x-auto">
      <DataTable
        mobileLayout="scroll"
        className="w-full min-w-[500px]"
        wrapperClassName="border-0"
        columns={columns.map((column) => ({ ...column, className: "p-2" }))}
        rows={journalFields}
        rowKey={(field) => field.id}
        emptyMessage=""
        footerRows={
          <TableRow>
            <TableCell colSpan={5} className="px-3 py-2">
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
                {t("vouchers.addRow")}
              </Button>
            </TableCell>
          </TableRow>
        }
      />
    </div>
  );
}

type LineFieldProps = Pick<JournalLinesProps, "model"> & { index: number };

function AmountField({ index, model: { journalForm, handleJournalKeyDown } }: LineFieldProps) {
  const { t } = useModuleTranslation(vouchersCatalog);
  return (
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
              aria-label={t("vouchers.amountLine", { value: String(index + 1) })}
              data-testid={`input-journal-amount-${index}`}
              onKeyDown={(event) => handleJournalKeyDown(event, index, "amount")}
            />
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

function NarrationField({ index, model: { journalForm } }: LineFieldProps) {
  const { t } = useModuleTranslation(vouchersCatalog);
  return (
    <FormField
      control={journalForm.control}
      name={`entries.${index}.narration`}
      render={({ field: narrationField }) => (
        <FormItem>
          <FormControl>
            <Input
              {...narrationField}
              value={narrationField.value ?? ""}
              placeholder={t("vouchers.optionalNote2")}
              className="text-sm h-8"
              aria-label={t("vouchers.narrationLine", { value: String(index + 1) })}
              data-testid={`input-journal-narration-${index}`}
            />
          </FormControl>
        </FormItem>
      )}
    />
  );
}
