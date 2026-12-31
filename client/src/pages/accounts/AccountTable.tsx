import { useMemo } from "react";
import { BLUE_HEAD_CLASS, TABLE_OPTIONS_CLASS } from "@/components/pageLook";
import { cn } from "@/lib/utils";
import { DirectoryChunks } from "@/components/DirectoryChunks";
import { ErpListTable } from "@/erp-core";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/page-state";
import { AccountTableToolbar } from "./AccountTableToolbar";
import { useAccountTableState, type AccountTableProps } from "./useAccountTableState";
import { renderAccountTableParent, renderAccountTableChild } from "./renderAccountTableRowGroup";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountsCatalog } from "@/i18n/catalog/accounts";

/** Name, number and the open arrow; the side and the balance only where balances may be seen. */
const accountColumns = (hideBalances: boolean) => (hideBalances ? 3 : 5);

function AccountTableBody({
  tableProps,
  tableState,
}: {
  tableProps: AccountTableProps;
  tableState: ReturnType<typeof useAccountTableState>;
}) {
  const { t } = useModuleTranslation(accountsCatalog);
  const { expandedParents, searchActive, hideBalances } = tableProps;
  const { parents, childMap } = tableState;
  const rows = useMemo(
    () =>
      parents.flatMap((account) => {
        const expanded = searchActive || expandedParents.has(account.id);
        const parent = { account, child: false, expanded };
        const kids = expanded ? childMap.get(account.accountId) : undefined;
        return kids ? [parent, ...kids.map((account) => ({ account, child: true, expanded: false }))] : [parent];
      }),
    [parents, childMap, searchActive, expandedParents]
  );
  const { arranging, move } = tableProps.order;
  const actions = { ...tableProps, ...tableState, arranging, onMove: move };
  return rows.length > 0 ? (
    <DirectoryChunks
      table
      columns={accountColumns(hideBalances)}
      count={rows.length}
      render={(start, end) =>
        rows
          .slice(start, end)
          .map((row) =>
            row.child
              ? renderAccountTableChild(row.account, actions)
              : renderAccountTableParent(row.account, row.expanded, actions)
          )
      }
    />
  ) : (
    <TableBody>
      <TableRow>
        <TableCell colSpan={accountColumns(hideBalances)}>
          <EmptyState title={t("accounts.noAccountsFoundLabel")} />
        </TableCell>
      </TableRow>
    </TableBody>
  );
}

export function AccountTable(props: AccountTableProps) {
  const { t, tNode } = useModuleTranslation(accountsCatalog);
  const { order, hideBalances } = props;
  const tableState = useAccountTableState(order, props.displayLayout, props.filteredAccounts, props.filterScope);
  const { headers } = tableState;
  return (
    // Its parts sit beside the page's search box in one wrapping row.
    <div className="contents">
      <AccountTableToolbar
        canArrange={order.canArrange}
        arranging={order.arranging}
        isSavingOrder={order.isSaving}
        onArrangeChange={order.setArranging}
        showZeroBalances={tableState.showZeroBalances}
        setShowZeroBalances={tableState.setShowZeroBalances}
      />

      {headers.active && (
        <div className="flex w-full flex-wrap items-center gap-2 px-4 text-xs text-muted-foreground">
          <span>{tNode("accounts.showingMatching", { count: headers.filteredRows.length })}</span>
          <button type="button" className="underline" onClick={headers.clear}>
            {t("accounts.clearColumnFilters")}
          </button>
        </div>
      )}

      <div className="flex w-full flex-wrap gap-1 px-3 sm:hidden" aria-label={t("accounts.accountDirectory")}>
        {headers.render("name", "mobile")}
        {headers.render("accountId", "mobile")}
      </div>

      <div className={cn("w-full min-w-0", BLUE_HEAD_CLASS, TABLE_OPTIONS_CLASS)}>
        {/* Fixed layout on phones so long account names truncate instead of pushing balances off-screen.
            A fixed table takes its column widths from the first row, so the balance width sits on the
            header cell too; on the body cell alone the columns split 50/50 and squeezed the names. */}
        <ErpListTable pageKey="account-list" className="max-sm:table-fixed" scrollLabel={t("accounts.erpAccounts")}>
          <TableHeader>
            <TableRow>
              <TableHead className="h-10 ps-5">
                <span className="sm:hidden">{t("accounts.accountNameCode")}</span>
                <div className="hidden sm:block">{headers.render("name", "desktop")}</div>
              </TableHead>
              <TableHead className="h-10 max-sm:hidden">{headers.render("accountId", "desktop")}</TableHead>
              {!hideBalances && <TableHead className="h-10 max-sm:hidden">{t("accounts.side")}</TableHead>}
              {!hideBalances && (
                <TableHead className="h-10 text-end pe-5 max-sm:w-32 max-sm:pe-3">{t("accounts.balance")}</TableHead>
              )}
              <TableHead className="h-10 w-10 max-sm:hidden">
                <span className="sr-only">{t("accounts.openAccount")}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <AccountTableBody tableProps={props} tableState={tableState} />
        </ErpListTable>
      </div>
    </div>
  );
}
