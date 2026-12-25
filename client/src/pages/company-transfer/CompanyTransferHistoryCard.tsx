import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { useCompany } from "@/contexts/CompanyContext";
import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { companyTransferCatalog } from "@/i18n/catalog/company-transfer";
import { Undo2 } from "lucide-react";
import { formatUsdBase, type useCompanyTransferState } from "./useCompanyTransferState";

type State = ReturnType<typeof useCompanyTransferState>;
type Transfer = State["transfers"][number];

/** The company's complete transfer list. Amount is money and is never a filter option. */
const transferColumns = defineLoadedTableColumns(
  ["date", "from", "fromAccount", "to", "toAccount", "note"] as const,
  { date: "Date", from: "From", fromAccount: "From Account", to: "To", toAccount: "To Account", note: "Note" },
  { date: "date", from: "text", fromAccount: "text", to: "text", toAccount: "text", note: "text" },
  {
    date: (t: Transfer) => t.transferDate || null,
    from: (t: Transfer) => t.fromCompanyName || null,
    fromAccount: (t: Transfer) => t.fromAccountName || null,
    to: (t: Transfer) => t.toCompanyName || null,
    toAccount: (t: Transfer) => t.toAccountName || null,
    note: (t: Transfer) => t.description || null,
  }
);

function TransferHistoryTable({ rows, setUndoTarget }: { rows: Transfer[] } & Pick<State, "setUndoTarget">) {
  const { t: mt } = useModuleTranslation(companyTransferCatalog);
  return (
    <DataTable
      wrapperClassName="rounded-none border-0"
      rows={rows}
      rowKey={(transfer) => transfer.id}
      rowProps={(transfer) => ({ "data-testid": `row-transfer-${transfer.id}` })}
      columns={[
        { id: "date", header: "Date", className: "text-sm", cell: (t) => t.transferDate },
        {
          id: "from",
          header: "From",
          phone: "title",
          className: "text-sm font-medium",
          cell: (t) => t.fromCompanyName,
        },
        {
          id: "fromAccount",
          header: "From Account",
          className: "text-sm text-muted-foreground",
          cell: (t) => t.fromAccountName,
        },
        { id: "to", header: "To", className: "text-sm font-medium", cell: (t) => t.toCompanyName },
        {
          id: "toAccount",
          header: "To Account",
          className: "text-sm text-muted-foreground",
          cell: (t) => t.toAccountName,
        },
        {
          id: "amount",
          header: "Amount",
          className: "font-mono text-sm font-semibold",
          cell: (t) => formatUsdBase(t.amount),
        },
        {
          id: "note",
          header: "Note",
          className: "text-sm text-muted-foreground",
          value: (t) => t.description,
        },
        {
          id: "undo",
          header: "Undo",
          phone: "actions",
          align: "end",
          cell: (t) => (
            <Button
              aria-label={mt("company-transfer.undo")}
              size="icon"
              variant="ghost"
              onClick={() => setUndoTarget(t)}
              data-testid={`button-undo-${t.id}`}
            >
              <Undo2 className="h-4 w-4" />
            </Button>
          ),
        },
      ]}
    />
  );
}

export function CompanyTransferHistoryCard({
  isLoading,
  refetchTransfers,
  setUndoTarget,
  transfers,
  transfersError,
}: Pick<State, "isLoading" | "refetchTransfers" | "setUndoTarget" | "transfers" | "transfersError">) {
  const { t: mt } = useModuleTranslation(companyTransferCatalog);
  const { selectedCompany } = useCompany();
  const rules = useToolbarColumnRules(
    transfers,
    transferColumns,
    String(selectedCompany?.id ?? ""),
    "company-transfer-history",
    "Transfer column filters"
  );
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
        <CardTitle className="text-base">{mt("company-transfer.transferHistory")}</CardTitle>
        <RowsExportMenu
          title={mt("company-transfer.companyTransferHistory")}
          sheetName="Transfer History"
          rows={rules.filteredRows}
          columns={[
            { header: "Date", value: (transfer) => transfer.transferDate },
            { header: "From", value: (transfer) => transfer.fromCompanyName },
            { header: "From Account", value: (transfer) => transfer.fromAccountName },
            { header: "To", value: (transfer) => transfer.toCompanyName },
            { header: "To Account", value: (transfer) => transfer.toAccountName },
            { header: "Amount (USD)", value: (transfer) => transfer.amount, type: "number" },
            { header: "Note", value: (transfer) => transfer.description ?? "—" },
          ]}
          resource="erp.accounts"
        />
      </CardHeader>
      <CardContent className="p-0">
        {isLoading ? (
          <LoadingState className="m-4" />
        ) : transfersError && transfers.length === 0 ? (
          <ErrorState onAction={() => void refetchTransfers()} actionLabel="Try again" className="m-4" />
        ) : transfers.length === 0 ? (
          <EmptyState title={mt("company-transfer.noTransfersYet")} className="m-4" />
        ) : (
          <>
            <div className="px-4 pt-3">{rules.controls}</div>
            {rules.noMatches ? (
              <p className="m-4 text-sm text-muted-foreground">{uiLabel("noRowsMatchFilters")}</p>
            ) : (
              <TransferHistoryTable rows={rules.filteredRows} setUndoTarget={setUndoTarget} />
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
