import { formatFixed } from "@/lib/format";
import { ArrowDownCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TableBody, TableCell, TableRow } from "@/components/ui/table";
import { useFactoryEmployeeWithdrawalsTabState } from "./useFactoryEmployeeWithdrawalsTabState";
import { FactoryPayrollMessage } from "@/i18n/catalog/factory-payroll";

export function renderTableBody(
  shown: import("./FactoryEmployeeWithdrawalsTabHelpers").Employee[],
  recordChanges: ReturnType<typeof useFactoryEmployeeWithdrawalsTabState>["recordChanges"],
  setSingleForm: ReturnType<typeof useFactoryEmployeeWithdrawalsTabState>["setSingleForm"],
  setSingleOpen: React.Dispatch<React.SetStateAction<boolean>>
) {
  return (
    <TableBody>
      {shown.map((emp) => {
        const bal = parseFloat(emp.currentBalance || "0");
        return (
          <TableRow key={emp.id} data-testid={`row-employee-${emp.id}`}>
            <TableCell className="font-medium">
              {emp.firstName} {emp.lastName}
            </TableCell>
            <TableCell className="text-sm text-muted-foreground">{emp.code || "—"}</TableCell>
            <TableCell className={`text-end font-mono ${bal < 0 ? "text-destructive-soft-foreground" : ""}`}>
              {formatFixed(emp.currentBalance)}
            </TableCell>
            <TableCell>
              {recordChanges.allowed && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setSingleForm((f) => ({ ...f, employeeId: String(emp.id) }));
                    setSingleOpen(true);
                  }}
                  data-testid={`button-withdraw-${emp.id}`}
                >
                  <ArrowDownCircle className="h-3 w-3 me-1" /> <FactoryPayrollMessage k="factory-payroll.withdraw" />
                </Button>
              )}
            </TableCell>
          </TableRow>
        );
      })}
    </TableBody>
  );
}
