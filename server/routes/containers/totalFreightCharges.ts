// Extracted from ./containerFreightWriteRoutes.ts
import { sumMoney, toMoney } from "../../lib/money";

export function totalFreightCharges(
  poAmounts: Array<
    Record<
      "freight" | "surcharge" | "fumigation" | "documentCharges" | "discount" | "otherCharges",
      Parameters<typeof toMoney>[0]
    >
  >
) {
  const totalCharges = sumMoney(
    poAmounts.flatMap((po) => [
      po.freight,
      po.surcharge,
      po.fumigation,
      po.documentCharges,
      toMoney(po.discount).negated(),
      po.otherCharges,
    ])
  );
  return totalCharges;
}
