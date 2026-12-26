import { FactoryPayrollMessage } from "@/i18n/catalog/factory-payroll";
import { formatNamedDate } from "@/lib/format/namedDates";
import type { AmountDueRecord } from "./BulkAdvanceWorkerAmountsTable";

/** The days an amount due covers, and the last day already paid. */
export function DuePeriod({ due }: { due: AmountDueRecord[number] }) {
  return (
    <>
      <FactoryPayrollMessage
        k="factory-payroll.period2"
        params={{
          fmtDate: formatNamedDate(due.periodStart, "day"),
          fmtDate2: formatNamedDate(due.periodEnd, "day"),
        }}
      />
      {due.lastPaidThrough && (
        <span className="block">
          <FactoryPayrollMessage
            k="factory-payroll.lastPaidThrough"
            params={{ fmtDate: formatNamedDate(due.lastPaidThrough, "day") }}
          />
        </span>
      )}
    </>
  );
}
