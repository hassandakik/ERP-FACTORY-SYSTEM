// Extracted from ./PropertyRentalUnitsTable.tsx
import type { Unit } from "./property-rental/types";
import { fmtMoneyCurrency } from "./property-rental/utils";

export function PropertyRentalUnitsTableSection4({
  u,
  isPropertiesRental,
  isFactoryShopTable,
}: {
  u: Unit;
  isPropertiesRental: boolean;
  isFactoryShopTable: boolean;
}) {
  return (
    <td
      className={`px-3 py-2 text-right tabular-nums font-semibold ${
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
      <span
        className={
          isFactoryShopTable
            ? "factory-rentals-money-pill"
            : isPropertiesRental
              ? "properties-rentals-money-pill"
              : undefined
        }
      >
        {u.contract
          ? fmtMoneyCurrency(
              (
                u as unknown as Unit & {
                  guaranteeRemaining: string | number | null | undefined;
                }
              ).guaranteeRemaining ?? u.contract.guaranteeAmount,
              u.contract.currency
            )
          : "—"}
      </span>
    </td>
  );
}
