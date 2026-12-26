// Extracted from ./POSCustomers.tsx
import { TableCell, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { drCrClass } from "@/lib/formatNumber";
import { usePOSCustomersState } from "./usePOSCustomersState";
import type { POSCustomer } from "./usePOSCustomersState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

export function CustomerBalanceRow({
  customer,
  setStatementCustomer,
  formatCashAmount,
}: { customer: POSCustomer } & Pick<
  ReturnType<typeof usePOSCustomersState>,
  "formatCashAmount" | "setStatementCustomer"
>) {
  const { t } = useModuleTranslation(posCatalog);
  return (
    <TableRow
      className="cursor-pointer hover-elevate"
      onClick={() => setStatementCustomer(customer)}
      data-testid={`row-customer-${customer.id}`}
    >
      <TableCell className="font-medium text-sm">
        <span className="underline decoration-dotted underline-offset-2">{customer.legalName}</span>
      </TableCell>
      <TableCell className="text-sm hidden sm:table-cell text-muted-foreground">{customer.phone || "—"}</TableCell>
      <TableCell className="text-end font-mono text-sm">{formatCashAmount(customer.balance || 0)}</TableCell>
      <TableCell>
        <Badge
          variant="secondary"
          className={drCrClass(customer.balanceSide || "Dr")}
          data-testid={`badge-balance-side-${customer.id}`}
        >
          {customer.balanceSide || t("pos.dr")}
        </Badge>
      </TableCell>
    </TableRow>
  );
}
