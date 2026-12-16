// Extracted from ./LedgerVouchers.tsx
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import {
  ledgerVoucherFields,
  ledgerVoucherKinds,
  ledgerVoucherLabels,
  ledgerVoucherValues,
} from "./ledgerVoucherHeaders";

export const headerColumns = defineLoadedTableColumns(
  ledgerVoucherFields,
  ledgerVoucherLabels,
  ledgerVoucherKinds,
  ledgerVoucherValues
);
