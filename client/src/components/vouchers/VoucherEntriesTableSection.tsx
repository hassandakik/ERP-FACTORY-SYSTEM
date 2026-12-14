// Extracted from ./VoucherEntriesTable.tsx to keep that module under the source-size cap.
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormControl, FormField, FormItem, FormMessage } from "@/components/ui/form";
import { Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { ENTRY_TYPE_BADGE } from "./VoucherEntriesTableTypes";
import { VoucherAmountInputCell, VoucherNarrationInputCell, VoucherRemoveEntryButton } from "./VoucherEntryInputCells";
import { useVoucherEntriesTableState } from "./useVoucherEntriesTableState";
import { voidAsync } from "@/lib/voidAsync";

export function VoucherEntriesTableSection({
  activeRow,
  amountCurrencyOverride,
  entries,
  fields,
  form,
  formatEntryAmount,
  handleAccountKeyDown,
  handleAddRow,
  handleAmountBlur,
  handleAmountKeyDown,
  hasAnyAmount,
  mode,
  onRowBlur,
  onRowFocus,
  remove,
  renderBalanceLine,
  runningTotals,
  setSidebarSearchValue,
  total,
}: Pick<
  ReturnType<typeof useVoucherEntriesTableState>,
  | "activeRow"
  | "amountCurrencyOverride"
  | "entries"
  | "fields"
  | "form"
  | "formatEntryAmount"
  | "handleAccountKeyDown"
  | "handleAddRow"
  | "handleAmountBlur"
  | "handleAmountKeyDown"
  | "hasAnyAmount"
  | "mode"
  | "onRowBlur"
  | "onRowFocus"
  | "remove"
  | "renderBalanceLine"
  | "runningTotals"
  | "setSidebarSearchValue"
  | "total"
>) {
  return (
    <div className="voucher-entries-table hidden sm:block border rounded-md overflow-x-auto">
      <table className="w-full">
        {/* Below the form's sticky save footer (z-20), which it otherwise paints over on short screens. */}
        <thead className="bg-muted sticky top-0 z-10">
          <tr className="text-[11px] uppercase tracking-wider text-muted-foreground">
            <th className="text-center px-2 py-2 font-semibold w-8">#</th>
            <th className="text-start px-2 py-2 font-semibold min-w-[10rem]">Account</th>
            <th className="text-start px-2 py-2 font-semibold w-24 hidden lg:table-cell">Type</th>
            <th className="text-end px-2 py-2 font-semibold w-[22%] min-w-[6.5rem]">
              {amountCurrencyOverride === "EUR" ? "Amount (EUR)" : "Amount"}
            </th>
            <th className="text-start px-2 py-2 font-semibold w-[24%] hidden md:table-cell">Narration</th>
            <th className="text-end px-2 py-2 font-semibold w-28 hidden lg:table-cell">Running</th>
            <th className="w-10">
              <span className="sr-only">Remove</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {fields.map((field, index) => {
            const entry = entries[index];
            const isEmpty = !entry?.accountId || entry.accountId === 0;
            const typeBadge = entry?.accountType ? ENTRY_TYPE_BADGE[entry.accountType] : null;
            return (
              <tr
                key={field.id}
                className={cn(
                  "border-t hover-elevate",
                  activeRow === index &&
                    (mode === "payment"
                      ? "bg-amber-50/60 dark:bg-amber-950/20 shadow-[inset_2px_0_0_#f59e0b]"
                      : "bg-emerald-50/60 dark:bg-emerald-950/20 shadow-[inset_2px_0_0_#10b981]")
                )}
              >
                <td className="px-2 py-1.5 text-center text-[11px] font-mono text-muted-foreground tabular-nums align-top pt-3">
                  {index + 1}
                </td>
                <td className="px-2 py-1.5">
                  <FormField
                    control={form.control}
                    name={`entries.${index}.accountName`}
                    render={({ field: accountField }) => (
                      <FormItem>
                        <FormControl>
                          <Input
                            {...accountField}
                            placeholder="Type to search..."
                            className="text-sm h-8"
                            aria-label={`Account, line ${index + 1}`}
                            data-testid={`input-account-${index}`}
                            onChange={(event) => {
                              accountField.onChange(event);
                              setSidebarSearchValue(event.target.value);
                            }}
                            onFocus={() => onRowFocus(index, "account")}
                            onKeyDown={voidAsync((event) => handleAccountKeyDown(event, index))}
                            onBlur={() => setTimeout(() => onRowBlur(), 200)}
                          />
                        </FormControl>
                        {!isEmpty && typeBadge && (
                          <span
                            className={`lg:hidden inline-block text-[11px] font-medium px-1.5 py-0 rounded-sm mt-0.5 ${typeBadge.cls}`}
                          >
                            {typeBadge.label}
                          </span>
                        )}
                        {renderBalanceLine(index)}
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </td>
                <td className="px-2 py-1.5 align-top pt-3 hidden lg:table-cell">
                  {!isEmpty && typeBadge && (
                    <span className={`inline-block text-[11px] font-medium px-1.5 py-0 rounded-sm ${typeBadge.cls}`}>
                      {typeBadge.label}
                    </span>
                  )}
                </td>
                <td className="px-2 py-1.5">
                  <VoucherAmountInputCell
                    form={form}
                    index={index}
                    onKeyDown={handleAmountKeyDown}
                    onBlur={handleAmountBlur}
                    onFocus={() => onRowFocus(index, "amount")}
                  />
                </td>
                <td className="px-2 py-1.5 hidden md:table-cell">
                  <VoucherNarrationInputCell form={form} index={index} />
                </td>
                <td className="px-2 py-1.5 align-top pt-3 text-end hidden lg:table-cell">
                  <span
                    className="text-xs font-mono tabular-nums text-muted-foreground"
                    data-testid={`text-running-${index}`}
                  >
                    {runningTotals[index] > 0 ? formatEntryAmount(runningTotals[index]) : "—"}
                  </span>
                </td>
                <td className="px-1 py-1.5 align-top pt-2">
                  {fields.length > 1 && (
                    <VoucherRemoveEntryButton
                      index={index}
                      onRemove={remove}
                      testId={`button-remove-${index}`}
                      className="h-8 w-8"
                      iconClassName="h-4 w-4 text-muted-foreground"
                    />
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot className="bg-muted/30 border-t">
          <tr>
            <td colSpan={7} className="px-2 py-2">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8"
                  onClick={handleAddRow}
                  data-testid="button-add-row"
                >
                  <Plus className="h-3.5 w-3.5 me-1.5" />
                  Add Row
                </Button>
                <p className="text-[11px] text-muted-foreground hidden xl:block pointer-coarse:hidden">
                  <kbd className="px-1 py-0.5 bg-muted rounded-sm text-[11px]">Tab</kbd> next field
                  <kbd className="px-1 py-0.5 bg-muted rounded-sm text-[11px] ms-2">↵</kbd> new row
                  <kbd className="px-1 py-0.5 bg-muted rounded-sm text-[11px] ms-2">↑↓</kbd> move
                </p>
                {hasAnyAmount && (
                  <div className="text-end xl:hidden">
                    <div className="text-[11px] text-muted-foreground uppercase tracking-wider">Subtotal</div>
                    <div className="text-sm font-semibold font-mono tabular-nums">{formatEntryAmount(total)}</div>
                  </div>
                )}
              </div>
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
