import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ChevronDown, FileDown, Printer, RotateCcw, UserCheck, UserX } from "lucide-react";
import type { AttendanceStatus } from "../types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";

export type AttendancePrintKind = "blank" | "results" | "excel-blank" | "excel-results";

/** The attendance page's Actions menu (bulk marking, reset, printing and exports). */
export function AttendanceActionsMenu({
  disabled,
  canChange = true,
  onMarkAll,
  onReset,
  onPrint,
}: {
  disabled: boolean;
  /** False for roles that may not change existing attendance: hides marking and reset. */
  canChange?: boolean;
  onMarkAll: (status: AttendanceStatus) => void;
  onReset: () => void;
  onPrint: (kind: AttendancePrintKind) => void;
}) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="default"
          data-testid="button-actions-dropdown"
          disabled={disabled}
          className="rounded-xl"
        >
          {t("factory-staff.actions")}
          <ChevronDown className="ms-1 h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        {canChange && (
          <>
            <DropdownMenuItem data-testid="menu-mark-all-present" onClick={() => onMarkAll("Present")}>
              <UserCheck className="me-2 h-4 w-4" />
              {t("factory-staff.markAllPresent")}
            </DropdownMenuItem>
            <DropdownMenuItem data-testid="menu-mark-all-absent" onClick={() => onMarkAll("Absent")}>
              <UserX className="me-2 h-4 w-4" />
              {t("factory-staff.markAllAbsent")}
            </DropdownMenuItem>
            <DropdownMenuItem data-testid="menu-reset" onClick={onReset}>
              <RotateCcw className="me-2 h-4 w-4" />
              {t("factory-staff.reset")}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuItem data-testid="menu-print-blank" onClick={() => onPrint("blank")}>
          <Printer className="me-2 h-4 w-4" />
          {t("factory-staff.printBlankSheet")}
        </DropdownMenuItem>
        <DropdownMenuItem data-testid="menu-export-excel-blank" onClick={() => onPrint("excel-blank")}>
          <FileDown className="me-2 h-4 w-4" />
          {t("factory-staff.blankExcel")}
        </DropdownMenuItem>
        <DropdownMenuItem data-testid="menu-export-pdf" onClick={() => onPrint("results")}>
          <Printer className="me-2 h-4 w-4" />
          {t("factory-staff.printResults")}
        </DropdownMenuItem>
        <DropdownMenuItem data-testid="menu-export-excel" onClick={() => onPrint("excel-results")}>
          <FileDown className="me-2 h-4 w-4" />
          {t("factory-staff.exportExcel")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
