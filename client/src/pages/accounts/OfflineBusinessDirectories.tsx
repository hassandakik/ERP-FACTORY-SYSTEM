import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ErpListTable } from "@/erp-core/ErpListTable";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { parseSavedBusinessDirectory, type SafeDirectoryRow } from "./savedBusinessDirectories";
import { parseSavedAccountBalances, parseSavedPartyBalances, type SafeBalanceRow } from "./savedBalanceDirectories";
import { API } from "@/lib/api/endpoints";
import { formatDateTime, formatNumber } from "@/lib/format";

const formatAmount = (value: number) => formatNumber(value, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function BalanceDirectory({
  companyId,
  title,
  saved,
}: {
  companyId: number;
  title: string;
  saved?: { rows: SafeBalanceRow[]; cachedAt: number };
}) {
  return (
    <section className="space-y-2">
      <h3 className="text-lg font-semibold">{title}</h3>
      {!saved ? (
        <p role="status">This balance view wasn’t saved for this company.</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">Saved at {formatDateTime(saved.cachedAt)}</p>
          <ErpListTable companyId={companyId} pageKey={`offline-balance-${title}`} scrollLabel={`Saved ${title}`}>
            <TableHeader>
              <TableRow>
                <TableHead>{uiLabel("code")}</TableHead>
                <TableHead>{uiLabel("name")}</TableHead>
                <TableHead>{uiLabel("balance")}</TableHead>
                <TableHead>{uiLabel("side")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {saved.rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="font-mono">{row.code || "—"}</TableCell>
                  <TableCell>{row.name}</TableCell>
                  <TableCell>{formatAmount(row.balance)}</TableCell>
                  <TableCell>{row.balanceSide}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </ErpListTable>
        </>
      )}
    </section>
  );
}
function Directory({
  companyId,
  title,
  saved,
}: {
  companyId: number;
  title: string;
  saved?: { rows: SafeDirectoryRow[]; cachedAt: number };
}) {
  return (
    <section className="space-y-2">
      <h3 className="text-lg font-semibold">{title}</h3>
      {!saved ? (
        <p role="status">This directory wasn’t saved for this company.</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">Saved at {formatDateTime(saved.cachedAt)}</p>
          <ErpListTable companyId={companyId} pageKey={`offline-${title}`} scrollLabel={`Saved ${title}`}>
            <TableHeader>
              <TableRow>
                <TableHead>{uiLabel("code")}</TableHead>
                <TableHead>{uiLabel("name")}</TableHead>
                <TableHead>{uiLabel("status")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {saved.rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="font-mono">{r.code}</TableCell>
                  <TableCell>{r.name}</TableCell>
                  <TableCell>{r.active ? "Active" : "Inactive"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </ErpListTable>
        </>
      )}
    </section>
  );
}
export function OfflineAccountsDirectory({
  companyId,
  reads,
  now,
}: {
  companyId: number;
  reads: readonly SavedStockQueryRead[];
  now: number;
}) {
  const balances = reads
    .map((read) => parseSavedAccountBalances(read, now, companyId))
    .filter((value): value is NonNullable<ReturnType<typeof parseSavedAccountBalances>> => value !== null)
    .sort((a, b) => b.cachedAt - a.cachedAt)[0];
  const saved = reads
    .map((r) => parseSavedBusinessDirectory(r, now, API.ledgerAccounts.list.path, "/accounts"))
    .filter((r) => r !== null)
    .sort((a, b) => b.cachedAt - a.cachedAt)[0];
  return (
    <section className="space-y-4 sm:p-4 md:p-6" aria-labelledby="offline-accounts-heading">
      <h2 id="offline-accounts-heading" className="text-xl font-semibold">
        Accounts
      </h2>
      <p className="text-sm text-muted-foreground">
        Saved account balances · read only. Groups, bank details, statements, vouchers, exports, and edits require a
        connection.
      </p>
      {balances ? (
        <BalanceDirectory companyId={companyId} title="Ledger accounts" saved={balances} />
      ) : (
        <Directory companyId={companyId} title="Ledger accounts" saved={saved} />
      )}
    </section>
  );
}
export function OfflinePartiesDirectory({
  companyId,
  reads,
  now,
}: {
  companyId: number;
  reads: readonly SavedStockQueryRead[];
  now: number;
}) {
  const balance = (
    label: typeof API.offlineReports.supplierBalances.path | typeof API.offlineReports.customerBalances.path
  ) =>
    reads
      .map((read) => parseSavedPartyBalances(read, now, companyId, label))
      .filter((value): value is NonNullable<ReturnType<typeof parseSavedPartyBalances>> => value !== null)
      .sort((a, b) => b.cachedAt - a.cachedAt)[0];
  const latest = (label: typeof API.suppliers.list.path | typeof API.customers.list.path) =>
    reads
      .map((r) => parseSavedBusinessDirectory(r, now, label, "/parties"))
      .filter((r) => r !== null)
      .sort((a, b) => b.cachedAt - a.cachedAt)[0];
  return (
    <section className="space-y-4 sm:p-4 md:p-6" aria-labelledby="offline-parties-heading">
      <h2 id="offline-parties-heading" className="text-xl font-semibold">
        Parties
      </h2>
      <p className="text-sm text-muted-foreground">
        Saved party balances · read only. Contacts, tax IDs, payment terms, statements, orders, exports, and edits
        require a connection.
      </p>
      {balance(API.offlineReports.supplierBalances.path) ? (
        <BalanceDirectory
          companyId={companyId}
          title="Suppliers"
          saved={balance(API.offlineReports.supplierBalances.path)}
        />
      ) : (
        <Directory companyId={companyId} title="Suppliers" saved={latest(API.suppliers.list.path)} />
      )}
      {balance(API.offlineReports.customerBalances.path) ? (
        <BalanceDirectory
          companyId={companyId}
          title="Customers"
          saved={balance(API.offlineReports.customerBalances.path)}
        />
      ) : (
        <Directory companyId={companyId} title="Customers" saved={latest(API.customers.list.path)} />
      )}
    </section>
  );
}
