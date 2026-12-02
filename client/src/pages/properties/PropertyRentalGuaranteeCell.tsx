// Extracted from ./PropertyRentalUnitsTable.tsx
import { TableCell } from "@/components/ui/table";
import type { Unit } from "./property-rental/types";
import { useRentalDisplayMoney } from "./property-rental/rentalDisplayCurrency";

export function PropertyRentalGuaranteeCell({ u, isPropertiesRental }: { u: Unit; isPropertiesRental: boolean }) {
  const fmtMoneyCurrency = useRentalDisplayMoney();
  return (
    <TableCell
      className={`text-right tabular-nums font-semibold ${
        u.contract && Number(u.contract.guaranteeAmount) > 0
          ? u.contract.guaranteePostedToStatement
            ? isPropertiesRental
              ? "text-red-600 dark:text-red-400"
              : "text-green-600 dark:text-green-400"
            : isPropertiesRental
              ? "text-amber-600 dark:text-amber-400"
              : "text-red-600 dark:text-red-400"
          : "text-muted-foreground"
      }`}
    >
      {u.contract ? fmtMoneyCurrency(u.guaranteeRemaining ?? u.contract.guaranteeAmount, u.contract.currency) : "—"}
    </TableCell>
  );
}
