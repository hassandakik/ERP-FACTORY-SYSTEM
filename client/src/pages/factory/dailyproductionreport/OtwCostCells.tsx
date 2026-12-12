import { TableCell } from "@/components/ui/table";
import { ccySym, containerCost, num } from "../factoryotwtrackingtab/utils";
import type { FactoryOtwTrackingTabModel } from "./FactoryOtwTrackingTabModel";
import { useOtwViewingAmount } from "./useOtwViewingAmount";

type Props = { container: FactoryOtwTrackingTabModel["filtered"][number]; detailedView: boolean };

export function OtwCostCells({ container: c, detailedView }: Props) {
  const displayNative = useOtwViewingAmount();
  const cost = containerCost(c);
  const frSym = ccySym(c.freightCurrencyCode || c.currencyCode);
  const commSym = ccySym(c.commissionCurrencyCode || "USD");
  const dutySym = ccySym(c.currencyCode);
  return (
    <>
      <TableCell className="py-3 text-end font-semibold tabular-nums">
        {cost.amount > 0 ? displayNative(c.currencyCode, cost.symbol, cost.amount) : "—"}
      </TableCell>
      <TableCell className="py-3 text-end tabular-nums text-muted-foreground">
        {num(c.freight) > 0
          ? displayNative(c.freightCurrencyCode || c.currencyCode, frSym, num(c.freight))
          : "—"}
      </TableCell>
      {detailedView && (
        <TableCell className="py-3 text-end tabular-nums text-muted-foreground">
          {num(c.commissionAmount) > 0
            ? displayNative(c.commissionCurrencyCode || "USD", commSym, num(c.commissionAmount))
            : "—"}
        </TableCell>
      )}
      {detailedView && (
        <TableCell className="py-3 text-end tabular-nums text-muted-foreground">
          {num(c.dutyAmount) > 0 ? displayNative(c.currencyCode, dutySym, num(c.dutyAmount)) : "—"}
        </TableCell>
      )}
      {detailedView && (
        <TableCell className="py-3 text-muted-foreground">{c.destination || "—"}</TableCell>
      )}
    </>
  );
}
