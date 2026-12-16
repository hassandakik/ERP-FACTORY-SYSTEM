// Extracted from ./SalesReportBySaleView.tsx
import type { SalesReportItem, VoucherGroup } from "../types";

type ItemColumnId =
  | "qty"
  | "costPrice"
  | "hassanPrice"
  | "pricePerBale"
  | "costProfitBale"
  | "hassanProfitBale"
  | "costProfitTotal"
  | "hassanProfitTotal";

export interface SalesReportBySaleViewProps {
  allCompanies?: boolean;
  voucherGroups: VoucherGroup[];
  stockQueryHref: (item: SalesReportItem) => string | undefined;
  expandedVouchers: Set<number>;
  toggleVoucher: (id: number) => void;
  col: (id: ItemColumnId) => boolean;
  plFilter: "all" | "gain" | "loss";
  formatAmount: (amount: number | string | null | undefined) => string;
}
