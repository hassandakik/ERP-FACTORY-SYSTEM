import { FactoryPayrollMessage } from "@/i18n/catalog/factory-payroll";
import { formatDayMonth } from "@/lib/format";
import type { AmountDueRecord } from "./BulkAdvanceWorkerAmountsTable";

/** The days an amount due covers, and the last day already paid. */
export function DuePeriod({ due }: { due: AmountDueRecord[number] }) {
  return (
    <>
      <FactoryPayrollMessage
        k="factory-payroll.period2"
        params={{
          fmtDate: formatDayMonth(due.periodStart),
          fmtDate2: formatDayMonth(due.periodEnd),
        }}
      />
      {due.lastPaidThrough && (
        <span className="block">
          <FactoryPayrollMessage
            k="factory-payroll.lastPaidThrough"
            params={{ fmtDate: formatDayMonth(due.lastPaidThrough) }}
          />
        </span>
      )}
    </>
  );
}
