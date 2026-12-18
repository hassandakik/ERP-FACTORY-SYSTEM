import { guaranteePaid } from "./property-rental/paidStatus";
import { fmtMoneyCurrency as nativeMoney } from "./property-rental/utils";
// Extracted from ./PropertyRentalUnitsTable.tsx
import { TableCell } from "@/components/ui/table";
import type { Unit } from "./property-rental/types";
import { useRentalDisplayMoney } from "./property-rental/rentalDisplayCurrency";

export function PropertyRentalGuaranteeCell({ u, isPropertiesRental }: { u: Unit; isPropertiesRental: boolean }) {
  const fmtMoneyCurrency = useRentalDisplayMoney();
  return (
    <TableCell
      className={`text-end tabular-nums font-semibold ${
        u.contract && Number(u.contract.guaranteeAmount) > 0
          ? u.contract.guaranteePostedToStatement
            ? isPropertiesRental
              ? "text-destructive-soft-foreground"
              : "text-success-soft-foreground"
            : isPropertiesRental
              ? "text-warning-soft-foreground"
              : "text-destructive-soft-foreground"
          : "text-muted-foreground"
      }`}
    >
      {u.contract &&
      !isPropertiesRental &&
      guaranteePaid(u.contract) &&
      Number(u.guaranteeRemaining ?? u.contract.guaranteeAmount) === Number(u.contract.guaranteeAmount) ? (
        <>Paid · {nativeMoney(u.guaranteeRemaining ?? u.contract.guaranteeAmount, u.contract.currency)}</>
      ) : u.contract ? (
        fmtMoneyCurrency(u.guaranteeRemaining ?? u.contract.guaranteeAmount, u.contract.currency)
      ) : (
        "—"
      )}
    </TableCell>
  );
}
