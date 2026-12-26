import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { Customer } from "./types";
import { factorySalesText } from "@/i18n/catalog/factory-sales";

const text = (value: string | null | undefined) => (value && value.trim() ? value.trim() : null);

/*
 * /api/factory/customers is read page by page until the server reports no more
 * rows (completeStructuredList.ts), so the Name rule applies only to the
 * complete customer list of the Factory company, after the search, zero-balance
 * and Dr/Cr toolbar and before the client pages. Balance is a posted figure
 * that can be hidden by column preference and is never a facet.
 */
export const factoryCustomerColumns = defineLoadedTableColumns(
  ["name"] as const,
  {
    get name() {
      return factorySalesText("factory-sales.name");
    },
  },
  { name: "text" },
  { name: (row: Customer) => text(row.legalName) }
);
