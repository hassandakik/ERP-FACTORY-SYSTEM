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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import type { VoucherMoney } from "@/pages/vouchers/voucherMoney";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";

export function VoucherEntriesTableSection({
  activeRow,
  money,
  entries,
  fields,
  form,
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
  | "money"
  | "entries"
  | "fields"
  | "form"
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
  const { t, tNode } = useModuleTranslation(vouchersCatalog);
  return (
    <div className="voucher-entries-table hidden sm:block border rounded-md overflow-x-auto">
      <table className="w-full">
        {/* Below the form's sticky save footer (z-20), which it otherwise paints over on short screens. */}
        <EntriesTableHead money={money} />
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
                            placeholder={t("vouchers.typeToSearch")}
                            className="text-sm h-8"
                            aria-label={t("vouchers.accountLine", { value: String(index + 1) })}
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
                    {runningTotals[index] > 0 ? money.format(runningTotals[index]) : "—"}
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
                  {t("vouchers.addRow")}
                </Button>
                <p className="text-[11px] text-muted-foreground hidden xl:block pointer-coarse:hidden">
                  <kbd className="px-1 py-0.5 bg-muted rounded-sm text-[11px]">Tab</kbd>{" "}
                  {tNode("vouchers.nextFieldNewRow", {
                    kbd: <kbd className="px-1 py-0.5 bg-muted rounded-sm text-[11px] ms-2">↵</kbd>,
                    kbd2: <kbd className="px-1 py-0.5 bg-muted rounded-sm text-[11px] ms-2">↑↓</kbd>,
                  })}
                </p>
                {hasAnyAmount && (
                  <div className="text-end xl:hidden">
                    <div className="text-[11px] text-muted-foreground uppercase tracking-wider">
                      {t("vouchers.subtotal")}
                    </div>
                    <div className="text-sm font-semibold font-mono tabular-nums">{money.format(total)}</div>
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

function EntriesTableHead({ money }: { money: VoucherMoney }) {
  const { t, tNode } = useModuleTranslation(vouchersCatalog);
  return (
    <thead className="bg-muted sticky top-0 z-10">
      <tr className="text-[11px] uppercase tracking-wider text-muted-foreground">
        <th className="text-center px-2 py-2 font-semibold w-8">#</th>
        <th className="text-start px-2 py-2 font-semibold min-w-[10rem]">{t("vouchers.account")}</th>
        <th className="text-start px-2 py-2 font-semibold w-24 hidden lg:table-cell">{t("vouchers.type")}</th>
        <th className="text-end px-2 py-2 font-semibold w-[22%] min-w-[6.5rem]">
          {tNode("vouchers.amount2", { value: money.currency === "USD" ? "" : ` (${money.currency})` })}
        </th>
        <th className="text-start px-2 py-2 font-semibold w-[24%] hidden md:table-cell">{t("vouchers.narration2")}</th>
        <th className="text-end px-2 py-2 font-semibold w-28 hidden lg:table-cell">{t("vouchers.running")}</th>
        <th className="w-10">
          <span className="sr-only">{t("vouchers.remove2")}</span>
        </th>
      </tr>
    </thead>
  );
}
