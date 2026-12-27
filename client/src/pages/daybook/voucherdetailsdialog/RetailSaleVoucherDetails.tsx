import { CodeLabel } from "@/components/CodeLabel";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { companyDataKey, frontendQueryPolicies } from "@/lib/frontendDataArchitecture";
import { formatMoneyDisplay } from "@/lib/moneyDisplay";
import { searchRetailSalesHistory } from "@/pages/pos/retailApi";
import type { RetailSale } from "@/pages/pos/retailPosTypes";
import { SaleBreakdown } from "@/pages/retail/SaleBreakdown";
import type { Voucher } from "../types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { daybookCatalog } from "@/i18n/catalog/daybook";

/** Retail settlement posts a Journal, not a normal ERP POS stock-line voucher. */
export function retailSaleIdFromVoucher(voucher: Pick<Voucher, "voucherType" | "voucherNumber">): number | null {
  if (voucher.voucherType !== "Journal") return null;
  const match = /^RETAIL-SALE-([1-9]\d*)$/.exec(voucher.voucherNumber);
  const id = match ? Number(match[1]) : 0;
  return Number.isSafeInteger(id) && id > 0 && id <= 2147483647 ? id : null;
}

/** A receipt number is only a lookup hint: the persisted voucher link must also match. */
export function findLinkedRetailSale(sales: RetailSale[], saleId: number, voucherId: number) {
  return sales.find((sale) => sale.id === saleId && sale.accountingVoucherId === voucherId);
}

export function RetailSaleVoucherDetails({
  companyId,
  voucherId,
  saleId,
  currency,
  locationName,
}: {
  companyId: number;
  voucherId: number;
  saleId: number;
  currency?: string | null;
  locationName?: string;
}) {
  const { t } = useModuleTranslation(daybookCatalog);
  const url = `/api/pos/retail/sales/search?receipt=${saleId}&limit=1`;
  const query = useQuery({
    queryKey: companyDataKey(url, companyId, "daybook-retail-sale", voucherId),
    queryFn: async () => {
      const sales = await searchRetailSalesHistory({ receipt: String(saleId), limit: 1 });
      return findLinkedRetailSale(sales, saleId, voucherId) ?? null;
    },
    ...frontendQueryPolicies.live,
    staleTime: 0,
    refetchOnMount: "always",
    retry: 1,
  });
  const sale = query.data;

  return (
    <section className="space-y-3" data-testid="retail-voucher-sale-details">
      <h3 className="text-lg font-semibold">{t("daybook.itemsSold")}</h3>
      {query.isLoading ? (
        <div className="space-y-2" role="status" aria-label={t("daybook.loadingSoldItems")}>
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : query.isError ? (
        <div className="rounded-lg border p-3 text-sm">
          <p>{t("daybook.couldNotLoadRetail")}</p>
          <Button variant="outline" size="sm" className="mt-2" onClick={() => void query.refetch()}>
            {t("daybook.tryAgain")}
          </Button>
        </div>
      ) : sale ? (
        <div className="space-y-3 rounded-lg border p-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm" data-no-translate>
            <span className="font-semibold">Sale #{sale.id}</span>
            <span>{sale.customerName || "Walk-in"}</span>
            {locationName && <span>{locationName}</span>}
            <span className="rounded bg-muted px-2 py-0.5 text-xs capitalize">
              <CodeLabel code={sale.status} />
            </span>
          </div>
          <SaleBreakdown
            sale={sale}
            formatAmount={currency ? (amount) => formatMoneyDisplay(amount, { currency }) : undefined}
          />
        </div>
      ) : (
        <p className="rounded-lg border p-3 text-sm text-muted-foreground">{t("daybook.noRetailSaleLinked")}</p>
      )}
    </section>
  );
}
