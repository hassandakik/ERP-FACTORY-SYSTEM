import { usePartnerTexts } from "@/hooks/usePartnerName";
import { salesReportCatalog } from "@/i18n/catalog/sales-report";
import { profitColor } from "../utils";

/** The partner's profit on a sale, an item or a place, coloured as a gain or a loss. */
export function PartnerProfit({
  amount,
  formatAmount,
  total = false,
}: {
  amount: number;
  formatAmount: (amount: number) => string;
  /** The figure sums up a whole card. */
  total?: boolean;
}) {
  const { tNode, partner } = usePartnerTexts(salesReportCatalog);
  const params = { ...partner, abs: formatAmount(Math.abs(amount)) };
  return (
    <span className={`font-mono ${total ? "font-semibold" : ""} ${profitColor(amount)}`}>
      {total ? tNode("sales-report.hassanSPL", params) : tNode("sales-report.hassanS", params)}
    </span>
  );
}
