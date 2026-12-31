import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { BLUE_HEAD_CLASS, SURFACE_CLASS } from "@/components/pageLook";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { netProfitReportCatalog } from "@/i18n/catalog/net-profit-report";
import { tonePillClass, type ColorTone } from "@/lib/statusColors";
import { cn } from "@/lib/utils";

interface ProfitAccount {
  name: string;
  debit: number;
  credit: number;
  balance: number;
}

export interface ProfitSection {
  id: string;
  title: string;
  accounts: readonly ProfitAccount[] | undefined;
  total: number;
  kind: "income" | "expense";
  tone: ColorTone;
}

const hasMovement = ({ debit, credit }: ProfitAccount) => debit !== 0 || credit !== 0;

/** One row per kind of income or expense; pressing a row lists its accounts. */
export function NetProfitBreakdown({ sections }: { sections: readonly ProfitSection[] }) {
  const { t } = useModuleTranslation(netProfitReportCatalog);
  const formatAmount = useDisplayUsdFormatter();
  const [openIds, setOpenIds] = useState<readonly string[]>([]);
  const isOpen = ({ id }: ProfitSection) => openIds.includes(id);
  const toggle = ({ id }: ProfitSection) =>
    setOpenIds((open) => (open.includes(id) ? open.filter((other) => other !== id) : [...open, id]));
  return (
    <section className={SURFACE_CLASS}>
      <div className="p-4">
        <h2 className="text-base font-semibold">{t("net-profit-report.accountBreakdown")}</h2>
        <p className="mt-1 text-xs text-muted-foreground">{t("net-profit-report.salesRevenueUsesThe")}</p>
      </div>
      <DataTable
        rows={sections}
        rowKey={({ id }) => id}
        onRowClick={toggle}
        renderRowDetail={(section) => (isOpen(section) ? <SectionAccounts section={section} /> : null)}
        className={BLUE_HEAD_CLASS}
        wrapperClassName="rounded-none border-0"
        cardsClassName="p-3"
        aria-label={t("net-profit-report.accountBreakdown")}
        columns={[
          {
            id: "type",
            header: t("net-profit-report.type"),
            cell: ({ title, tone }) => (
              <Badge variant="outline" className={tonePillClass(tone)}>
                {title}
              </Badge>
            ),
          },
          {
            id: "accounts",
            header: t("net-profit-report.accountsHeading"),
            numeric: true,
            value: ({ accounts }) => (accounts ?? []).filter(hasMovement).length,
          },
          {
            id: "amount",
            header: t("net-profit-report.amount"),
            numeric: true,
            className: ({ kind }) => cn("font-semibold", amountClass(kind)),
            value: ({ total }) => formatAmount(Math.abs(total), 0),
          },
          {
            id: "open",
            header: <span className="sr-only">{t("net-profit-report.showAccounts")}</span>,
            phone: "actions",
            width: "3rem",
            cell: (section) => (
              <button
                type="button"
                data-testid={`toggle-section-${section.id}`}
                aria-expanded={isOpen(section)}
                aria-label={`${t("net-profit-report.showAccounts")}: ${section.title}`}
                className="flex h-6 w-6 max-sm:h-11 max-sm:w-11 items-center justify-center rounded text-muted-foreground"
                onClick={(event) => {
                  event.stopPropagation();
                  toggle(section);
                }}
              >
                {isOpen(section) ? (
                  <ChevronDown className="h-4 w-4" />
                ) : (
                  <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />
                )}
              </button>
            ),
          },
        ]}
      />
    </section>
  );
}

function amountClass(kind: ProfitSection["kind"]) {
  return kind === "income" ? "text-success-soft-foreground" : "text-destructive-soft-foreground";
}

function SectionAccounts({ section }: { section: ProfitSection }) {
  const { t } = useModuleTranslation(netProfitReportCatalog);
  const formatAmount = useDisplayUsdFormatter();
  return (
    <DataTable
      rows={(section.accounts ?? []).filter(hasMovement)}
      rowKey={(_, index) => index}
      wrapperClassName="rounded-lg"
      aria-label={section.title}
      emptyMessage={t("net-profit-report.noAccountsWithTransactions")}
      columns={[
        { id: "account", header: t("net-profit-report.account"), value: ({ name }) => name },
        {
          id: "debit",
          header: t("net-profit-report.debit"),
          numeric: true,
          value: ({ debit }) => formatAmount(debit, 0),
        },
        {
          id: "credit",
          header: t("net-profit-report.credit"),
          numeric: true,
          value: ({ credit }) => formatAmount(credit, 0),
        },
        {
          id: "net",
          header: t("net-profit-report.net"),
          numeric: true,
          className: cn("font-medium", amountClass(section.kind)),
          value: ({ balance }) => `${balance < 0 ? "-" : ""}${formatAmount(Math.abs(balance), 0)}`,
        },
      ]}
    />
  );
}
