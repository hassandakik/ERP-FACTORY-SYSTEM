import type { DataTableColumnInput } from "@/components/ui/data-table";
import { currencySymbol } from "@shared/currencyCatalog";
import { factoryProductionText } from "@/i18n/catalog/factory-production";
import { containerCost, num } from "../factoryotwtrackingtab/utils";
import type { FactoryOtwTrackingTabModel } from "./FactoryOtwTrackingTabModel";
import { useOtwViewingAmount } from "./useOtwViewingAmount";

export type OtwRow = FactoryOtwTrackingTabModel["filtered"][number];

function OtwAmount({
  amount,
  currency,
  symbol,
}: {
  amount: number;
  currency: string | null | undefined;
  symbol: string;
}) {
  const displayNative = useOtwViewingAmount();
  return <>{amount > 0 ? displayNative(currency, symbol, amount) : "—"}</>;
}

/** Cost and freight stay out of the totals: each container keeps its own currency. */
export function otwCostColumns(t: typeof factoryProductionText, detailedView: boolean): DataTableColumnInput<OtwRow>[] {
  return [
    {
      id: "cost",
      header: t("factory-production.cost"),
      numeric: true,
      className: "py-3 font-semibold",
      cell: (c) => {
        const cost = containerCost(c);
        return <OtwAmount amount={cost.amount} currency={c.currencyCode} symbol={cost.symbol} />;
      },
    },
    {
      id: "freight",
      header: t("factory-production.freight"),
      numeric: true,
      className: "py-3 text-muted-foreground",
      cell: (c) => {
        const currency = c.freightCurrencyCode || c.currencyCode;
        return <OtwAmount amount={num(c.freight)} currency={currency} symbol={currencySymbol(currency)} />;
      },
    },
    detailedView && {
      id: "commission",
      header: t("factory-production.commission"),
      numeric: true,
      className: "py-3 text-muted-foreground",
      cell: (c) => {
        const currency = c.commissionCurrencyCode || "USD";
        return <OtwAmount amount={num(c.commissionAmount)} currency={currency} symbol={currencySymbol(currency)} />;
      },
    },
    detailedView && {
      id: "duty",
      header: t("factory-production.duty"),
      numeric: true,
      className: "py-3 text-muted-foreground",
      cell: (c) => (
        <OtwAmount amount={num(c.dutyAmount)} currency={c.currencyCode} symbol={currencySymbol(c.currencyCode)} />
      ),
    },
    detailedView && {
      id: "location",
      header: t("factory-production.location"),
      className: "py-3 text-muted-foreground",
      cell: (c) => c.destination || "—",
    },
  ];
}
