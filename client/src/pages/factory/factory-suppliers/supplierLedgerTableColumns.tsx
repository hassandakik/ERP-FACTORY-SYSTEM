// Columns of the supplier ledger (./SupplierStatementRows.tsx).
import type { StatementDisplayRow } from "./factorySupplierTypes";
import { amountPresentation, rowClass } from "./supplierStatementPresentation";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { ArrowRightLeft, Pencil, Trash2 } from "lucide-react";
import type { SupplierStatementRowsProps } from "./SupplierStatementRowsTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySuppliersCatalog, factorySuppliersText } from "@/i18n/catalog/factory-suppliers";
import { type DataTableColumn } from "@/components/ui/data-table";

/** Owed to the supplier reads red with CR, paid ahead reads green with DR. */
function BalanceText({ amount, text }: { amount: number; text: string }) {
  const tone =
    amount > 0
      ? "text-destructive-soft-foreground"
      : amount < 0
        ? "text-success-soft-foreground"
        : "text-muted-foreground";
  return (
    <span className={tone}>
      {text}
      {amount > 0 ? " CR" : amount < 0 ? " DR" : ""}
    </span>
  );
}

export function ledgerColumns({
  balanceByKey,
  currencyTotals,
  fmtCcAmt,
  formatDate,
  statusLabel,
  typeBadge,
}: Pick<SupplierStatementRowsProps, "balanceByKey" | "currencyTotals" | "formatDate" | "typeBadge"> & {
  fmtCcAmt: (currency: string, amount: number) => string;
  statusLabel: SupplierStatementRowsProps["statusDisplayLabel"];
}): DataTableColumn<StatementDisplayRow>[] {
  const t = factorySuppliersText;
  const netBalances = Object.entries(currencyTotals).filter(([, total]) => total !== 0);
  return [
    {
      id: "date",
      header: t("factory-suppliers.date"),
      className: "whitespace-nowrap text-sm",
      cell: (row) => formatDate(row.date || ""),
      footer: netBalances.length
        ? netBalances.map(([cc]) => <div key={cc}>{t("factory-suppliers.netBalance2", { cc })}</div>)
        : undefined,
      footerClassName: "whitespace-nowrap text-sm font-semibold text-muted-foreground",
    },
    { id: "type", header: t("factory-suppliers.type"), cell: (row) => typeBadge(row.type) },
    {
      id: "reference",
      header: t("factory-suppliers.reference"),
      phone: "title",
      className: "text-sm font-medium",
      cell: (row) => <LedgerReference row={row} statusLabel={statusLabel} />,
    },
    {
      id: "amount",
      header: t("factory-suppliers.amount2"),
      numeric: true,
      className: (row) => `text-sm font-medium ${rowClass(row)}`,
      cell: (row) => <LedgerAmount row={row} />,
    },
    {
      id: "balance",
      header: t("factory-suppliers.balance"),
      numeric: true,
      className: "text-sm font-medium",
      cell: (row) => {
        const entry = balanceByKey[row.key];
        const balance = entry?.bal ?? 0;
        return <BalanceText amount={balance} text={fmtCcAmt(entry?.cc ?? row.rowCc, balance)} />;
      },
      footer: netBalances.length
        ? netBalances.map(([cc, total]) => (
            <div key={cc}>
              <BalanceText amount={total} text={fmtCcAmt(cc, total)} />
            </div>
          ))
        : undefined,
      footerClassName: "text-sm font-bold",
    },
    {
      id: "actions",
      header: "",
      label: t("factory-suppliers.actions"),
      width: "2rem",
      phone: "actions",
      cell: (row) => <StatementRowActions row={row} />,
    },
  ];
}

function LedgerReference({
  row,
  statusLabel,
}: {
  row: StatementDisplayRow;
  statusLabel: SupplierStatementRowsProps["statusDisplayLabel"];
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex items-center gap-1 flex-wrap">
        <span>{row.ref}</span>
        {row.status && (
          <StatusBadge status={row.status} label={statusLabel(row.status)} showIcon={false} className="text-xs ms-1" />
        )}
      </div>
      {row.detail && <span className="text-xs text-muted-foreground font-normal">{row.detail}</span>}
    </div>
  );
}

function LedgerAmount({ row }: { row: StatementDisplayRow }) {
  const owed = row.type === "purchase" || row.type === "freight" || row.type === "commission";
  const side = row.optional
    ? factorySuppliersText("factory-suppliers.optional2")
    : owed
      ? "CR"
      : row.type === "payment"
        ? "DR"
        : null;
  return (
    <>
      {amountPresentation(row)}
      {row.amount}
      {side && <span className="ms-1 text-xs font-normal opacity-70">{side}</span>}
    </>
  );
}

function StatementRowActions({ row }: { row: StatementDisplayRow }) {
  const { t } = useModuleTranslation(factorySuppliersCatalog);
  return (
    <div className="flex items-center gap-1">
      {row.onMove && (
        <Button variant="ghost" size="icon" title={t("factory-suppliers.moveToAnotherSupplier")} onClick={row.onMove}>
          <ArrowRightLeft className="h-3.5 w-3.5 text-brand-soft-foreground" />
        </Button>
      )}
      {row.onEdit && (
        <Button aria-label={t("factory-suppliers.edit")} variant="ghost" size="icon" onClick={row.onEdit}>
          <Pencil className="h-3.5 w-3.5 text-muted-foreground" />
        </Button>
      )}
      {row.onDelete && (
        <Button aria-label={t("factory-suppliers.delete")} variant="ghost" size="icon" onClick={row.onDelete}>
          <Trash2 className="h-3.5 w-3.5 text-destructive" />
        </Button>
      )}
    </div>
  );
}
