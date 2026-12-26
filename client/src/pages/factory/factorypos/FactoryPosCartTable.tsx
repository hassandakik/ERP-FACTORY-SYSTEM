/**
 * Desktop Factory POS cart grid and its totals block (summary, expense
 * deductions and the credit-sale balance preview).
 *
 * Split out of FactoryPOS.tsx unchanged: same COLUMNS layout, same read-only
 * behaviour on the trailing empty row, same deduction arithmetic and the same
 * previous-balance/after-sale calculation for credit customers.
 */
import { Plus, Trash2, CreditCard, ShoppingCart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { COLUMNS, formatNum } from "./utils";
import type { FactoryPosModel } from "./useFactoryPosModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

function CreditSaleSummary({ model }: { model: FactoryPosModel }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const { ccPrefix, total } = model;
  const custObj = (model.allCustomers || []).find((c) => String(c.id) === model.selectedCustomerId);
  const prevBal = custObj ? parseFloat(custObj.balance || "0") : 0;
  const prevBalSide = custObj?.balanceSide || "Dr";
  const prevNet = prevBalSide === "Dr" ? prevBal : -prevBal;
  const afterSale = prevNet + total;
  return (
    <div className="mt-2 rounded-md border bg-muted/30 p-3 space-y-1.5 text-sm" data-testid="credit-sale-summary">
      <div className="flex items-center gap-1.5 font-medium text-xs text-muted-foreground uppercase tracking-wide mb-1">
        <CreditCard className="h-3.5 w-3.5" />
        {t("factory-sales.creditSaleSummary")}
      </div>
      {custObj && (
        <div className="flex justify-between">
          <span className="text-muted-foreground">{t("factory-sales.previousBalance")}</span>
          <span className="font-mono">
            {prevNet >= 0 ? `${t("factory-sales.dr")} ` : `${t("factory-sales.cr")} `}
            {ccPrefix}
            {formatNum(Math.abs(prevNet))}
          </span>
        </div>
      )}
      <div className="flex justify-between">
        <span className="text-muted-foreground">{t("factory-sales.thisSaleDr")}</span>
        <span className="font-mono">
          +{ccPrefix}
          {formatNum(total)}
        </span>
      </div>
      <div className="flex justify-between font-semibold border-t border-border pt-1.5">
        <span>{t("factory-sales.balanceAfterSale")}</span>
        <span className="font-mono" data-testid="text-balance-after-sale">
          {afterSale >= 0 ? `${t("factory-sales.dr")} ` : `${t("factory-sales.cr")} `}
          {ccPrefix}
          {formatNum(Math.abs(afterSale))}
        </span>
      </div>
    </div>
  );
}

function ExpenseDeductions({ model }: { model: FactoryPosModel }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const { ccPrefix, totalExpenseAmount, netTotal } = model;
  return (
    <div className="sm:max-w-lg ms-auto space-y-2">
      {model.expenseRows.map((exp, idx) => (
        <div key={exp.id} className="flex gap-2 items-center">
          <Select value={exp.accountId} onValueChange={(v) => model.updateExpenseRow(idx, "accountId", v)}>
            <SelectTrigger
              className="flex-1 min-w-0"
              aria-label={t("factory-sales.expenseAccount")}
              data-testid={`select-expense-account-${idx}`}
            >
              <SelectValue placeholder={t("factory-sales.expenseAccount")} />
            </SelectTrigger>
            <SelectContent>
              {(model.ledgerAccounts || []).map((a) => (
                <SelectItem key={a.id} value={String(a.id)}>
                  {a.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            placeholder={t("factory-sales.description")}
            value={exp.description}
            onChange={(e) => model.updateExpenseRow(idx, "description", e.target.value)}
            className="w-28 shrink-0"
            data-testid={`input-expense-description-${idx}`}
          />
          <NumericInput
            inputMode="decimal"
            placeholder={t("factory-sales.amount")}
            value={exp.amount}
            onChange={(e) => model.updateExpenseRow(idx, "amount", e.target.value)}
            className="w-24 shrink-0 text-end font-mono"
            data-testid={`input-expense-amount-${idx}`}
          />
          <Button
            aria-label={t("factory-sales.remove")}
            variant="ghost"
            size="icon"
            onClick={() => model.removeExpenseRow(idx)}
            data-testid={`button-remove-expense-${idx}`}
          >
            <Trash2 className="h-4 w-4 text-destructive" />
          </Button>
        </div>
      ))}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <AddExpenseButton model={model} />
        {totalExpenseAmount > 0 && (
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <span>{t("factory-sales.deductions")}</span>
              <span className="font-mono text-destructive">
                -{ccPrefix}
                {formatNum(totalExpenseAmount)}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-base font-medium">{t("factory-sales.netCash")}</span>
              <span className="text-xl font-semibold font-mono" data-testid="text-net-total">
                {ccPrefix}
                {formatNum(netTotal)}
              </span>
            </div>
          </div>
        )}
        {model.paymentType === "CREDIT" && <CreditSaleSummary model={model} />}
      </div>
    </div>
  );
}

function AddExpenseButton({ model }: Pick<Parameters<typeof ExpenseDeductions>[0], "model">) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <Button
      variant="outline"
      size="sm"
      onClick={model.addExpenseRow}
      className="rounded-xl border-warning-soft-border text-warning-soft-foreground hover:border-warning hover:bg-warning-soft"
      data-testid="button-add-deduction"
    >
      <Plus className="h-3.5 w-3.5 me-1" />
      {t("factory-sales.addDeduction")}
    </Button>
  );
}

function CartRows({ model }: { model: FactoryPosModel }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const { ccPrefix } = model;
  return (
    <div className="max-h-(--workspace-side-list-max-height) min-h-[215px] overflow-y-auto">
      {model.rows.map((row, idx) => (
        <div key={row.id} className="flex border-b border-muted/50 hover-elevate">
          <div className="w-10 flex items-center justify-center border-e border-muted/50 h-10 text-xs text-muted-foreground">
            {row.productId ? idx + 1 : ""}
          </div>
          {COLUMNS.map((col) => (
            <div key={col.key} className={`${col.width} border-e h-10 ${col.key === "amount" ? "bg-muted/30" : ""}`}>
              {col.key === "delete" ? (
                row.productId ? (
                  <div className="flex items-center justify-center h-full">
                    <Button
                      aria-label={t("factory-sales.delete")}
                      variant="ghost"
                      size="icon"
                      onClick={() => model.deleteRow(idx)}
                      data-testid={`button-delete-row-${idx}`}
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                ) : null
              ) : col.key === "amount" ? (
                <div className="flex items-center justify-end h-full px-3 font-mono text-sm text-muted-foreground">
                  {row.productId ? `${ccPrefix}${formatNum(row.quantity * row.unitPrice)}` : ""}
                </div>
              ) : col.key === "productName" ? (
                <CartProductName row={row} />
              ) : (
                <input
                  ref={(el) => {
                    model.inputRefs.current[`${idx}-${col.key}`] = el;
                  }}
                  type="number"
                  aria-label={col.label}
                  inputMode="decimal"
                  value={cartInputValue(row, col.key)}
                  onChange={(e) =>
                    row.productId && model.updateRow(idx, col.key as "quantity" | "unitPrice", e.target.value)
                  }
                  readOnly={!row.productId || !!row.refSacReference}
                  className={`w-full h-full px-3 bg-transparent outline-hidden focus:bg-accent/20 text-sm font-mono text-end ${!row.productId ? "cursor-default" : ""}`}
                  data-testid={`input-${col.key}-${idx}`}
                />
              )}
            </div>
          ))}
        </div>
      ))}
      {model.validRows.length === 0 && (
        <div
          className="flex min-h-44 flex-col items-center justify-center gap-2 px-4 py-7 text-center"
          data-testid="pos-empty-state"
        >
          <span className="rounded-2xl bg-warning-soft p-4 text-warning-soft-foreground">
            <ShoppingCart className="h-9 w-9" aria-hidden="true" />
          </span>
          <p className="text-base font-semibold">{t("factory-sales.addProductsToThe")}</p>
          <p className="max-w-sm text-xs text-muted-foreground">{t("factory-sales.selectALocationThen")}</p>
        </div>
      )}
    </div>
  );
}

export function FactoryPosCartTable({ model }: { model: FactoryPosModel }) {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  const { ccPrefix, validRows, totalQty, totalWeight, total } = model;
  return (
    <>
      <div className="table-responsive">
        <div className="min-w-[400px]">
          {/* Header */}
          <div className="sticky top-0 z-30 flex border-b border-warning-soft-border bg-warning-soft">
            <div className="w-10 flex items-center justify-center border-e border-muted h-10 text-xs text-muted-foreground">
              #
            </div>
            {COLUMNS.map((col) => (
              <div
                key={col.key}
                className={`${col.width} flex items-center px-3 border-e border-muted h-10 text-xs text-muted-foreground`}
              >
                {col.label}
              </div>
            ))}
          </div>

          {/* Rows */}
          <CartRows model={model} />
        </div>
      </div>

      {/* Total Section */}
      <div className="space-y-3 border-t border-warning-soft-border bg-orange-500/5 p-4">
        {/* Summary row */}
        <div className="flex flex-col sm:flex-row sm:justify-end items-stretch sm:items-center gap-2 sm:gap-6 sm:max-w-lg ms-auto">
          <div className="flex items-center justify-between sm:justify-start gap-2 text-sm flex-wrap">
            <span className="text-muted-foreground">{t("factory-sales.items2")}</span>
            <span className="font-mono">{validRows.length}</span>
            <span className="text-muted-foreground ms-2">{t("factory-sales.qty3")}</span>
            <span className="font-mono" data-testid="text-total-qty">
              {totalQty}
            </span>
            {totalWeight > 0 && (
              <>
                <span className="text-muted-foreground ms-2">{t("factory-sales.wt2")}</span>
                <span className="font-mono" data-testid="text-total-weight">
                  {tNode("factory-sales.kg", { totalWeight: formatNum(totalWeight) })}
                </span>
              </>
            )}
          </div>
          <div className="flex items-center justify-between sm:justify-start gap-2">
            <span className="text-lg font-medium">{t("factory-sales.total2")}</span>
            <span
              className="rounded-xl bg-orange-600 px-4 py-2 font-mono text-xl font-bold tabular-nums text-white shadow-sm dark:bg-orange-500 sm:text-2xl"
              data-testid="text-grand-total"
            >
              {ccPrefix}
              {formatNum(total)}
            </span>
          </div>
        </div>

        {/* Expense deductions */}
        <ExpenseDeductions model={model} />
      </div>
    </>
  );
}

function cartInputValue(row: FactoryPosModel["rows"][number], column: string) {
  if (!row.productId) return "";
  return column === "quantity" ? row.quantity : row.unitPrice;
}

function CartProductName({ row }: { row: FactoryPosModel["rows"][number] }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <div className="flex items-center h-full px-3 text-sm font-medium">
      {row.productId ? (
        <div className="min-w-0">
          <div className="truncate">{row.productName}</div>
          {row.articleCode && <div className="text-xs text-muted-foreground truncate">{row.articleCode}</div>}
        </div>
      ) : (
        <span className="text-muted-foreground/50 text-xs">{t("factory-sales.clickAProduct")}</span>
      )}
    </div>
  );
}
