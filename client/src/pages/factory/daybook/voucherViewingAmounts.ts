import type { UsdReportProjection } from "@/lib/usdReportProjection";
import type { VoucherViewEntry } from "./entry-views/types";
import { sumDaybookViewAmounts } from "./daybookViewMoney";
import { formatVoucherSide, voucherSideMoney } from "./voucherViewMoney";

/** Use exactly the same posted-native projection for each line and the footer. */
export function getVoucherViewingAmounts(
  rows: readonly VoucherViewEntry[],
  currencyCode: string,
  voucherType: string,
  projection: UsdReportProjection
) {
  const totalDebit = sumDaybookViewAmounts(
    rows.map((row) => voucherSideMoney(row, "debit", currencyCode)),
    projection
  );
  const totalCredit = sumDaybookViewAmounts(
    rows.map((row) => voucherSideMoney(row, "credit", currencyCode)),
    projection
  );
  const totalAmount =
    voucherType === "Payment"
      ? totalDebit
      : voucherType === "Receipt"
        ? totalCredit
        : totalDebit === null || totalCredit === null
          ? null
          : Math.max(totalDebit, totalCredit);
  const formatSide = (row: VoucherViewEntry, side: "debit" | "credit") =>
    formatVoucherSide(voucherSideMoney(row, side, currencyCode), projection);
  return { totalDebit, totalCredit, totalAmount, formatSide };
}
