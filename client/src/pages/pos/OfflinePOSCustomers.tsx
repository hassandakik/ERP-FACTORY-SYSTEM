import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ErpListTable } from "@/erp-core/ErpListTable";
import { API } from "@/lib/api/endpoints";
import { formatDateTime, formatNumber } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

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
    if (url.origin !== "https://offline.invalid" || url.pathname !== API.pos.customers.path || url.search || url.hash)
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
  const { t, tNode } = useModuleTranslation(posCatalog);

  const saved = reads
    .map((read) => parseSaved(read, now))
    .filter((value): value is Saved => value !== null)
    .sort((a, b) => b.cachedAt - a.cachedAt)[0];
  return (
    <section className="space-y-4 sm:p-4 md:p-6" aria-labelledby="offline-pos-customers-heading">
      <h2 id="offline-pos-customers-heading" className="text-xl font-semibold">
        {t("pos.savedCustomers.posCustomers")}
      </h2>
      <p className="text-sm text-muted-foreground">{t("pos.savedCustomers.customerScope")}</p>
      {!saved ? (
        <p role="status">{t("pos.savedCustomers.unavailable")}</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {tNode("pos.savedCustomers.savedScope", {
              cachedAt: formatDateTime(saved.cachedAt),
            })}
          </p>
          <p>{tNode("pos.savedCustomers.customers", { count: saved.customers.length })}</p>
          <ErpListTable
            companyId={companyId}
            pageKey="offline-pos-customers"
            scrollLabel={t("pos.savedPosCustomerBalances")}
          >
            <TableHeader>
              <TableRow>
                <TableHead>{t("pos.savedCustomers.customer")}</TableHead>
                <TableHead>{t("pos.savedCustomers.balance")}</TableHead>
                <TableHead>{t("pos.savedCustomers.side")}</TableHead>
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
