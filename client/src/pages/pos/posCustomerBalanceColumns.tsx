import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import type { DataTableColumn } from "@/components/ui/data-table";
import { drCrClass } from "@/lib/balanceSide";
import { posText } from "@/i18n/catalog/pos";
import type { POSCustomer, usePOSCustomersState } from "./usePOSCustomersState";

/** The customer list: who, their phone, and what they owe or are owed. */
export function posCustomerBalanceColumns(
  formatCashAmount: ReturnType<typeof usePOSCustomersState>["formatCashAmount"],
  renderMenu: (field: "name" | "phone") => ReactNode
): DataTableColumn<POSCustomer>[] {
  return [
    {
      id: "name",
      header: posText("pos.pOSCustomers.customerName2"),
      headerMenu: renderMenu("name"),
      headerClassName: "text-xs",
      className: "font-medium text-sm",
      cell: (customer) => <span className="underline decoration-dotted underline-offset-2">{customer.legalName}</span>,
    },
    {
      id: "phone",
      header: posText("pos.phone"),
      headerMenu: renderMenu("phone"),
      headerClassName: "text-xs hidden sm:table-cell",
      className: "text-sm hidden sm:table-cell text-muted-foreground",
      phone: "hidden",
      cell: (customer) => customer.phone || "—",
    },
    {
      id: "balance",
      header: posText("pos.pOSCustomers.balance"),
      headerClassName: "text-xs",
      align: "end",
      className: "font-mono text-sm",
      cell: (customer) => formatCashAmount(customer.balance || 0),
    },
    {
      id: "side",
      header: posText("pos.pOSCustomers.side"),
      headerClassName: "text-xs",
      cell: (customer) => (
        <Badge
          variant="secondary"
          className={drCrClass(customer.balanceSide || "Dr")}
          data-testid={`badge-balance-side-${customer.id}`}
        >
          {customer.balanceSide || posText("pos.dr")}
        </Badge>
      ),
    },
  ];
}
