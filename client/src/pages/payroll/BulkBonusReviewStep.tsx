// Extracted from ./BulkBonusDialog.tsx
import { DataTable } from "@/components/ui/data-table";
import type { BulkDialogsProps } from "./BulkDialogsTypes";
import type { BulkBonusController } from "./useBulkBonus";
import type { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

/** The bonuses about to be posted, one line per employee. */
export function BulkBonusReviewStep({
  bonus,
  employeeStaff,
  formatAmount,
}: {
  bonus: BulkBonusController;
  employeeStaff: BulkDialogsProps["employeeStaff"];
  formatAmount: ReturnType<typeof useCurrencyContext>["formatAmount"];
}) {
  const { t } = useModuleTranslation(payrollCatalog);
  const { bulkBonusAmounts, pendingBonuses, bulkBonusNotes, bulkBonusDate } = bonus;
  return (
    <div className="space-y-4">
      <div className="border rounded-md overflow-hidden">
        <div className="max-h-[420px] overflow-y-auto max-sm:max-h-none max-sm:overflow-visible">
          <DataTable
            columns={[
              {
                id: "employee",
                header: t("payroll.employeeLabel"),
                className: "font-medium",
                cell: (emp) => (
                  <>
                    {emp.firstName} {emp.lastName}
                  </>
                ),
              },
              {
                id: "description",
                header: t("payroll.description"),
                className: "max-w-[200px] truncate text-sm text-muted-foreground",
                cell: (emp) => pendingBonuses[emp.id]?.description || bulkBonusNotes || t("payroll.bonus"),
              },
              {
                id: "amount",
                header: t("payroll.amount"),
                numeric: true,
                className: "font-mono font-semibold",
                cell: (emp) => formatAmount(parseFloat(bulkBonusAmounts[emp.id] || "0")),
              },
            ]}
            rows={employeeStaff.filter((emp) => parseFloat(bulkBonusAmounts[emp.id] || "0") > 0)}
            rowKey={(emp) => emp.id}
          />
        </div>
      </div>

      <div className="pt-2 border-t">
        <div className="text-sm">
          <span className="text-muted-foreground">{t("payroll.total")} </span>
          <span className="font-semibold font-mono">
            {formatAmount(Object.values(bulkBonusAmounts).reduce((sum, amt) => sum + (parseFloat(amt) || 0), 0))}
          </span>
          <span className="text-muted-foreground ms-2">
            {t("payroll.employeeCount", {
              count: Object.values(bulkBonusAmounts).filter((amt) => parseFloat(amt) > 0).length,
            })}
          </span>
          {bulkBonusDate && <span className="text-muted-foreground ms-2">· {bulkBonusDate}</span>}
        </div>
      </div>
    </div>
  );
}
