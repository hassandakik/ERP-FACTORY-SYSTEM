// Extracted from ./AgentStatementPanelView.tsx
import { ArrowRightLeft } from "lucide-react";
import { EmptyState } from "@/components/ui/page-state";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { drCrClass } from "@/lib/formatNumber";
import { AgentStatementVoucherRow } from "./AgentStatementVoucherRow";
import type { Account } from "@/pages/agents/agentStatementMath";
import type { GroupedVoucher } from "@/pages/agents/agentStatementMath";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { agentsCatalog } from "@/i18n/catalog/agents";

export function AgentStatementTransactionsTable({
  selectedAccount,
  openingBalance,
  formatAmount,
  openingSide,
  vouchersWithBalance,
  phone,
  periodDebit,
  periodCredit,
  closingSide,
  closingBalance,
  shownIds,
  noMatches,
}: {
  selectedAccount: Account;
  openingBalance: number;
  formatAmount: (value: number) => string;
  openingSide: "Dr" | "Cr";
  vouchersWithBalance: GroupedVoucher[];
  phone: boolean;
  periodDebit: number;
  periodCredit: number;
  closingSide: "Dr" | "Cr";
  closingBalance: number;
  /** Vouchers the column rules keep on screen; the rest stay in the printed statement only. */
  shownIds: ReadonlySet<number>;
  noMatches: boolean;
}) {
  const { t } = useModuleTranslation(agentsCatalog);

  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-white shadow-sm dark:border-blue-400/25 dark:bg-card print:rounded-none print:border-0 print:shadow-none">
      <Table mobileLayout="cards">
        <AgentStatementTableHead />
        <TableBody>
          {/* Opening Balance row */}
          <TableRow
            className="bg-slate-50/90 hover:bg-slate-50/90 dark:bg-card dark:hover:bg-card"
            data-testid="row-opening-balance"
          >
            <TableCell className="py-3 text-xs font-bold text-muted-foreground uppercase tracking-wider" colSpan={3}>
              {t("agents.openingBalance")}
            </TableCell>
            <TableCell className="py-3 text-end font-mono text-sm text-foreground">
              {selectedAccount.type === "supplier"
                ? openingBalance < 0
                  ? formatAmount(Math.abs(openingBalance))
                  : "—"
                : openingBalance > 0
                  ? formatAmount(openingBalance)
                  : "—"}
            </TableCell>
            <TableCell className="py-3 text-end font-mono text-sm text-foreground">
              {selectedAccount.type === "supplier"
                ? openingBalance > 0
                  ? formatAmount(openingBalance)
                  : "—"
                : openingBalance < 0
                  ? formatAmount(Math.abs(openingBalance))
                  : "—"}
            </TableCell>
            <TableCell className="py-3 text-end font-mono text-sm font-semibold">
              {formatAmount(Math.abs(openingBalance))}{" "}
              <span className="text-xs font-normal text-muted-foreground">{openingSide}</span>
            </TableCell>
          </TableRow>

          {noMatches && (
            <TableRow className="print:hidden">
              <TableCell colSpan={6} className="py-6 text-center text-sm text-muted-foreground">
                {t("agents.noRowsMatchTheColumnFilters")}
              </TableCell>
            </TableRow>
          )}
          {vouchersWithBalance.length === 0 ? (
            <TableRow>
              <TableCell colSpan={6}>
                <EmptyState
                  icon={ArrowRightLeft}
                  title={t("agents.noTransactions")}
                  description={t("agents.noActivityInThisPeriod")}
                />
              </TableCell>
            </TableRow>
          ) : (
            vouchersWithBalance.map((v, idx) => (
              <AgentStatementVoucherRow
                key={v.voucherId}
                voucher={v}
                striped={idx % 2 === 1}
                shown={shownIds.has(v.voucherId)}
                phone={phone}
                accountType={selectedAccount.type}
                formatAmount={formatAmount}
              />
            ))
          )}

          {/* Closing Balance row */}
          {vouchersWithBalance.length > 0 && (
            <TableRow
              className="border-t-2 border-blue-200 bg-blue-50/75 hover:bg-blue-50/75 dark:border-blue-400/40 dark:bg-card dark:hover:bg-card"
              data-testid="row-closing-balance"
            >
              <TableCell colSpan={3} className="py-3 text-xs font-bold text-muted-foreground uppercase tracking-wider">
                {t("agents.closingBalance")}
              </TableCell>
              <TableCell className="py-3 text-end font-mono text-sm font-semibold text-foreground">
                {formatAmount(periodDebit)}
              </TableCell>
              <TableCell className="py-3 text-end font-mono text-sm font-semibold text-foreground">
                {formatAmount(periodCredit)}
              </TableCell>
              <TableCell className={`py-3 text-end font-mono text-sm font-bold ${drCrClass(closingSide)}`}>
                {formatAmount(Math.abs(closingBalance))}{" "}
                <span className={`text-xs font-normal ${drCrClass(closingSide)}`}>{closingSide}</span>
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}

function AgentStatementTableHead() {
  const { t } = useModuleTranslation(agentsCatalog);
  return (
    <TableHeader>
      <TableRow className="border-b border-border bg-slate-100/90 hover:bg-slate-100/90 dark:border-blue-400/20 dark:bg-card dark:hover:bg-card">
        <TableHead className="h-11 text-xs font-bold uppercase tracking-wider text-muted-foreground w-[120px]">
          {t("agents.date")}
        </TableHead>
        <TableHead className="h-11 text-xs font-bold uppercase tracking-wider text-muted-foreground w-[110px]">
          {t("agents.type")}
        </TableHead>
        <TableHead className="h-11 text-xs font-bold uppercase tracking-wider text-muted-foreground">
          {t("agents.particulars")}
        </TableHead>
        <TableHead className="h-11 text-xs font-bold uppercase tracking-wider text-muted-foreground text-end w-[130px]">
          {t("agents.debit")}
        </TableHead>
        <TableHead className="h-11 text-xs font-bold uppercase tracking-wider text-muted-foreground text-end w-[130px]">
          {t("agents.credit")}
        </TableHead>
        <TableHead className="h-11 text-xs font-bold uppercase tracking-wider text-muted-foreground text-end w-[145px]">
          {t("agents.balance")}
        </TableHead>
      </TableRow>
    </TableHeader>
  );
}
