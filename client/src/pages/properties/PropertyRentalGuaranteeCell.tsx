import { guaranteePaid } from "./property-rental/paidStatus";
// Extracted from ./PropertyRentalUnitsTable.tsx
import type { Unit } from "./property-rental/types";
import { useRentalDisplayMoney } from "./property-rental/rentalDisplayCurrency";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog } from "@/i18n/catalog/property-rental";

/** Green once the guarantee is on the statement, red while it is still owed; the landlord's list reads the other way. */
export function guaranteeClass(u: Unit, isPropertiesRental: boolean) {
  if (!u.contract || !(Number(u.contract.guaranteeAmount) > 0)) return "text-muted-foreground";
  if (u.contract.guaranteePostedToStatement)
    return isPropertiesRental ? "text-destructive-soft-foreground" : "text-success-soft-foreground";
  return isPropertiesRental ? "text-warning-soft-foreground" : "text-destructive-soft-foreground";
}

export function PropertyRentalGuarantee({ u, isPropertiesRental }: { u: Unit; isPropertiesRental: boolean }) {
  const { tNode } = useModuleTranslation(propertyRentalCatalog);
  const fmtMoneyCurrency = useRentalDisplayMoney();
  return (
    <>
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
    </>
  );
}
