/**
 * Compact transaction-type filters and clickable per-company summaries.
 * Selection and amounts are sourced from the original journal model.
 */
import { Building2 } from "lucide-react";
import { StatCard } from "@/components/StatCard";
import { formatCount, formatNumber } from "@/lib/format";
import { companyCardTone } from "../utils";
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
            className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2
              ${
                active
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:bg-primary/8 hover:text-primary"
              }`}
          >
            {chip.label}
          </button>
        );
      })}
    </div>
  );
}

/** One coloured card per company; pressing it lists only that company. */
export function JournalSummaryCards({ model }: { model: TransactionJournalModel }) {
  const { t } = useModuleTranslation(transactionJournalCatalog);
  if (model.isLoading || Object.keys(model.summaryByCompany).length === 0) return null;
  return (
    <div
      className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 xl:grid-cols-3"
      role="group"
      aria-label={t("transaction-journal.companyTransactionSummaries")}
    >
      {Object.entries(model.summaryByCompany).map(([id, row]) => (
        <StatCard
          key={id}
          filled
          compact
          title={row.name}
          value={formatCount(row.count)}
          unit={t("transaction-journal.entries", { count: row.count })}
          hint={companyAmounts(row)}
          icon={Building2}
          tone={companyCardTone(Number(id))}
          selected={model.selectedCos.includes(Number(id))}
          onClick={() => model.toggleCompanySelection(Number(id))}
          data-testid={`card-company-summary-${id}`}
        />
      ))}
    </div>
  );
}

/** "USD 14,830 · CFA 12,000"; nothing for a company without amounts. */
function companyAmounts({ usdDr, cfaDr }: { usdDr: number; cfaDr: number }) {
  const amounts = [
    ["USD", usdDr],
    ["CFA", cfaDr],
  ] as const;
  return amounts
    .filter(([, amount]) => amount > 0)
    .map(([currency, amount]) => `${currency} ${formatNumber(amount, { maximumFractionDigits: 0 })}`)
    .join(" · ");
}
