import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ErpListTable } from "@/erp-core/ErpListTable";
import { formatDateTime, formatNumber } from "@/lib/format";
import { offlineApi } from "@/lib/api/offlineEndpoints";

type Customer = { id: number; legalName: string; balance: number; balanceSide: "Dr" | "Cr" };
type Saved = { customers: Customer[]; cachedAt: number };

function parseSaved(read: SavedStockQueryRead, now: number): Saved | null {
  if (
    read.page !== "/pos-customers" ||
    read.expiresAt <= now ||
    read.cachedAt > now ||
    !Array.isArray(read.variants) ||
    read.variants.length
  )
    return null;
  try {
    const url = new URL(read.label, "https://offline.invalid");
    if (url.origin !== "https://offline.invalid" || url.pathname !== offlineApi.posCustomers || url.search || url.hash)
      return null;
    const customers = JSON.parse(read.body) as unknown;
    if (
      !Array.isArray(customers) ||
      customers.length > 100_000 ||
      !customers.every((value) => {
        if (!value || typeof value !== "object" || Array.isArray(value)) return false;
        const row = value as Record<string, unknown>;
        return (
          Number.isSafeInteger(row.id) &&
          Number(row.id) > 0 &&
          typeof row.legalName === "string" &&
          row.legalName.length <= 500 &&
          typeof row.balance === "number" &&
          Number.isFinite(row.balance) &&
          (row.balanceSide === "Dr" || row.balanceSide === "Cr")
        );
      })
    )
      return null;
    return { customers: customers as Customer[], cachedAt: read.cachedAt };
  } catch {
    return null;
  }
}

const amount = (value: number) => formatNumber(value, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function OfflinePOSCustomers({
  companyId,
  reads,
  now,
}: {
  companyId: number;
  reads: readonly SavedStockQueryRead[];
  now: number;
}) {
  const saved = reads
    .map((read) => parseSaved(read, now))
    .filter((value): value is Saved => value !== null)
    .sort((a, b) => b.cachedAt - a.cachedAt)[0];
  return (
    <section className="space-y-4 sm:p-4 md:p-6" aria-labelledby="offline-pos-customers-heading">
      <h2 id="offline-pos-customers-heading" className="text-xl font-semibold">
        POS Customers
      </h2>
      <p className="text-sm text-muted-foreground">
        Saved customer balances from one complete authorized company response. Phone numbers, statements, voucher
        details, printing, customer creation, and edits require a connection.
      </p>
      {!saved ? (
        <p role="status">A complete POS customer balance directory wasn’t saved for offline use.</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            Saved at {formatDateTime(saved.cachedAt)}. No customer pages, statements, or snapshots are combined.
          </p>
          <p>{saved.customers.length} customers</p>
          <ErpListTable companyId={companyId} pageKey="offline-pos-customers" scrollLabel="Saved POS customer balances">
            <TableHeader>
              <TableRow>
                <TableHead>Customer</TableHead>
                <TableHead>Balance</TableHead>
                <TableHead>Side</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {saved.customers.map((customer) => (
                <TableRow key={customer.id}>
                  <TableCell>{customer.legalName}</TableCell>
                  <TableCell>{amount(customer.balance)}</TableCell>
                  <TableCell>{customer.balanceSide}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </ErpListTable>
        </>
      )}
    </section>
  );
}
