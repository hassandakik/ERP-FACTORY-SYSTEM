/**
 * Compact transaction-type filters and clickable per-company summaries.
 * Selection and amounts are sourced from the original journal model.
 */
import { Building2, Check } from "lucide-react";
import { formatCount, formatNumber } from "@/lib/format";
import { companyColor } from "../utils";
import type { TransactionJournalModel } from "../useTransactionJournalModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { transactionJournalCatalog, transactionJournalText } from "@/i18n/catalog/transaction-journal";

const TYPE_CHIPS = [
  {
    get label() {
      return transactionJournalText("transaction-journal.all");
    },
    value: "all",
  },
  {
    get label() {
      return transactionJournalText("transaction-journal.offload");
    },
    value: "Offload",
  },
  {
    get label() {
      return transactionJournalText("transaction-journal.importPo");
    },
    value: "Import PO",
  },
  {
    get label() {
      return transactionJournalText("transaction-journal.payment");
    },
    value: "Payment",
  },
  {
    get label() {
      return transactionJournalText("transaction-journal.receipt");
    },
    value: "Receipt",
  },
  {
    get label() {
      return transactionJournalText("transaction-journal.sales");
    },
    value: "Sales",
  },
  {
    get label() {
      return transactionJournalText("transaction-journal.purchase");
    },
    value: "Purchase",
  },
  {
    get label() {
      return transactionJournalText("transaction-journal.stockTransfer");
    },
    value: "Stock Transfer",
  },
  {
    get label() {
      return transactionJournalText("transaction-journal.journal");
    },
    value: "Journal",
  },
  {
    get label() {
      return transactionJournalText("transaction-journal.mixed");
    },
    value: "Mixed",
  },
  {
    get label() {
      return transactionJournalText("transaction-journal.production");
    },
    value: "Production",
  },
  {
    get label() {
      return transactionJournalText("transaction-journal.consumption");
    },
    value: "Consumption",
  },
];

const COMPANY_STYLES = [
  "border-violet-200/80 bg-blue-50 text-violet-700 dark:border-violet-400/25 dark:bg-blue-950/70 dark:text-violet-200",
  "border-emerald-200/80 bg-emerald-50 text-success-soft-foreground dark:border-emerald-400/25 dark:bg-emerald-950/70  ",
  "border-fuchsia-200/80 bg-blue-50 text-fuchsia-700 dark:border-fuchsia-400/25 dark:bg-blue-950/65 dark:text-fuchsia-200",
] as const;

export function JournalTypeChips({ model }: { model: TransactionJournalModel }) {
  const { t } = useModuleTranslation(transactionJournalCatalog);
  return (
    <div
      className="flex items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:thin]"
      data-testid="type-chips"
      aria-label={t("transaction-journal.filterByTransactionType")}
    >
      {TYPE_CHIPS.map((chip) => {
        const active = model.voucherType === chip.value;
        return (
          <button
            key={chip.value}
            type="button"
            aria-pressed={active}
            onClick={() => model.setVoucherType(chip.value)}
            data-testid={`chip-type-${chip.value.replace(/\s+/g, "-").toLowerCase()}`}
            className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2
              ${
                active
                  ? "border-violet-600 text-white shadow-md shadow-violet-500/25 dark:border-violet-400/60"
                  : "border-border bg-white/85 text-muted-foreground hover:border-violet-300 hover:bg-violet-50 hover:text-violet-700 dark:border-white/15 dark:bg-white/[0.04] dark:hover:border-violet-400/40 dark:hover:bg-violet-400/10 dark:hover:text-white"
              }`}
          >
            {chip.label}
          </button>
        );
      })}
    </div>
  );
}

export function JournalSummaryCards({ model }: { model: TransactionJournalModel }) {
  const { t, tNode } = useModuleTranslation(transactionJournalCatalog);
  if (model.isLoading || Object.keys(model.summaryByCompany).length === 0) return null;
  return (
    <div
      className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3"
      aria-label={t("transaction-journal.companyTransactionSummaries")}
    >
      {Object.entries(model.summaryByCompany).map(([id, row], index) => {
        const selected = model.selectedCos.includes(Number(id));
        return (
          <button
            key={id}
            type="button"
            onClick={() => model.toggleCompanySelection(Number(id))}
            aria-pressed={selected}
            aria-label={t("transaction-journal.filterTransactionsFor", { name: row.name })}
            data-testid={`card-company-summary-${id}`}
            className={`relative flex min-h-[106px] w-full items-center gap-3 overflow-hidden rounded-2xl border p-4 text-start shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2 ${COMPANY_STYLES[index % COMPANY_STYLES.length]} ${selected ? "ring-2 ring-violet-500 ring-offset-2 dark:ring-offset-slate-950" : ""}`}
          >
            <div
              aria-hidden="true"
              className="absolute -bottom-14 -start-5 h-28 w-40 rounded-full bg-current opacity-[0.06] blur-2xl"
            />
            <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/75 shadow-sm dark:bg-white/10">
              <Building2 className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="relative min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span
                  className={`max-w-full truncate text-xs font-bold tracking-wide ${companyColor(Number(id))} rounded-md px-1.5 py-0.5`}
                >
                  {row.name}
                </span>
                {selected && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
              </div>
              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                {row.usdDr > 0 && (
                  <span>
                    {tNode("transaction-journal.usdDr", {
                      usdDr: (
                        <strong className="font-semibold tabular-nums">
                          {formatNumber(row.usdDr, { maximumFractionDigits: 0 })}
                        </strong>
                      ),
                    })}
                  </span>
                )}
                {row.cfaDr > 0 && (
                  <span>
                    {tNode("transaction-journal.cfaDr", {
                      cfaDr: (
                        <strong className="font-semibold tabular-nums">
                          {formatNumber(row.cfaDr, { maximumFractionDigits: 0 })}
                        </strong>
                      ),
                    })}
                  </span>
                )}
                {row.usdDr <= 0 && row.cfaDr <= 0 && <span>{t("transaction-journal.companyActivity")}</span>}
              </div>
            </div>
            <div className="relative shrink-0 border-s border-current/20 ps-3 text-center">
              <div className="text-xl font-extrabold leading-none tabular-nums">{formatCount(row.count)}</div>
              <div className="mt-1 text-[10px] font-medium text-muted-foreground">
                {t("transaction-journal.transactions")}
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
}
