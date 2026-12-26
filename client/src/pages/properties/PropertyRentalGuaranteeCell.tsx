import { guaranteePaid } from "./property-rental/paidStatus";
// Extracted from ./PropertyRentalUnitsTable.tsx
import { TableCell } from "@/components/ui/table";
import type { Unit } from "./property-rental/types";
import { useRentalDisplayMoney } from "./property-rental/rentalDisplayCurrency";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog } from "@/i18n/catalog/property-rental";

export function PropertyRentalGuaranteeCell({ u, isPropertiesRental }: { u: Unit; isPropertiesRental: boolean }) {
  const { tNode } = useModuleTranslation(propertyRentalCatalog);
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
        <>
          {tNode("property-rental.paid", {
            fmtMoneyCurrency: fmtMoneyCurrency(u.guaranteeRemaining ?? u.contract.guaranteeAmount, u.contract.currency),
          })}
        </>
      ) : u.contract ? (
        fmtMoneyCurrency(u.guaranteeRemaining ?? u.contract.guaranteeAmount, u.contract.currency)
      ) : (
        "—"
      )}
    </TableCell>
  );
}
