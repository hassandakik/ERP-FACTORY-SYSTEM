import { ArrowDownCircle, ArrowUpCircle, ChevronDown, Gift, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";
import { API } from "@/lib/api/endpoints";
import type { EmployeesTabProps } from "./EmployeesTabTypes";

/** Payroll actions for the whole team and Add Employee, beside the page title on the Employees tab. */
export function EmployeeHeaderActions({
  employeeStaff,
  pendingBonusCount,
  actions,
  canChangeExistingRecords,
  canCreate,
}: Pick<
  EmployeesTabProps,
  "employeeStaff" | "pendingBonusCount" | "actions" | "canChangeExistingRecords" | "canCreate"
>) {
  const { t } = useModuleTranslation(payrollCatalog);
  const canCreateEmployee = canCreate("POST", API.employees.list.path);
  return (
    <>
      {canChangeExistingRecords && employeeStaff.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" data-testid="button-open-payroll-actions">
              {t("payroll.payrollActions")}
              {pendingBonusCount > 0 && (
                <Badge className="ms-2" variant="default">
                  {pendingBonusCount}
                </Badge>
              )}
              <ChevronDown className="ms-1.5 h-3.5 w-3.5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuItem onClick={actions.openBulkDeposit} data-testid="button-open-bulk-deposit">
              <ArrowDownCircle className="me-2 h-4 w-4" /> {t("payroll.bulkDeposit")}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={actions.openBulkBonus} data-testid="button-open-bulk-bonus">
              <Gift className="me-2 h-4 w-4" /> {t("payroll.bulkBonusDeposit")}
              {pendingBonusCount > 0 && (
                <Badge className="ms-auto" variant="default">
                  {pendingBonusCount}
                </Badge>
              )}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={actions.openBulkWithdrawal} data-testid="button-open-bulk-withdrawal">
              <ArrowUpCircle className="me-2 h-4 w-4" /> {t("payroll.bulkWithdrawal")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}

      {canCreateEmployee && (
        <Button onClick={actions.openCreateEmployee} data-testid="button-create-employee">
          <Plus className="me-2 h-4 w-4" />
          {t("payroll.newEmployee")}
        </Button>
      )}
    </>
  );
}
