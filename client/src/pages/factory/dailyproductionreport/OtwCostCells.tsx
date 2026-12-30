import { currencySymbol } from "@shared/currencyCatalog";
import { TableCell } from "@/components/ui/table";
import { containerCost, num } from "../factoryotwtrackingtab/utils";
import type { FactoryOtwTrackingTabModel } from "./FactoryOtwTrackingTabModel";
import { useOtwViewingAmount } from "./useOtwViewingAmount";

type Props = { container: FactoryOtwTrackingTabModel["filtered"][number]; detailedView: boolean };

function OtwAmountCell({
  amount,
  currency,
  symbol,
  className = "py-3 text-end tabular-nums text-muted-foreground",
}: {
  amount: number;
  currency: string | null | undefined;
  symbol: string;
  className?: string;
}) {
  const displayNative = useOtwViewingAmount();
  return <TableCell className={className}>{amount > 0 ? displayNative(currency, symbol, amount) : "—"}</TableCell>;
}

function OtwDetailCostCells({ container: c }: Pick<Props, "container">) {
  const commissionCurrency = c.commissionCurrencyCode || "USD";
  return (
    <>
      <OtwAmountCell
        amount={num(c.commissionAmount)}
        currency={commissionCurrency}
        symbol={currencySymbol(commissionCurrency)}
      />
      <OtwAmountCell amount={num(c.dutyAmount)} currency={c.currencyCode} symbol={currencySymbol(c.currencyCode)} />
      <TableCell className="py-3 text-muted-foreground">{c.destination || "—"}</TableCell>
    </>
  );
}

export function OtwCostCells({ container: c, detailedView }: Props) {
  const cost = containerCost(c);
  const freightCurrency = c.freightCurrencyCode || c.currencyCode;
  return (
    <>
      <OtwAmountCell
        amount={cost.amount}
        currency={c.currencyCode}
        symbol={cost.symbol}
        className="py-3 text-end font-semibold tabular-nums"
      />
      <OtwAmountCell amount={num(c.freight)} currency={freightCurrency} symbol={currencySymbol(freightCurrency)} />
      {detailedView && <OtwDetailCostCells container={c} />}
    </>
  );
}
