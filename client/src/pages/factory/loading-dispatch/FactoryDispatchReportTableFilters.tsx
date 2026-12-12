import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";

export function FactoryDispatchReportFilterStatus({
  shown,
  total,
  clear,
}: {
  shown: number;
  total: number;
  clear: () => void;
}) {
  return (
    <div className="dispatch-print-hide flex flex-wrap items-center gap-2 text-xs" role="status">
      <span>
        Showing {shown} of {total}. Print and Excel still include the full report.
      </span>
      <Button variant="outline" size="sm" onClick={clear}>
        Clear column filters
      </Button>
    </div>
  );
}

/** Full audit printout is independent of the on-screen column rules. */
export function FactoryDispatchReportPrintRows({ rows }: { rows: ReactNode }) {
  return <tbody className="dispatch-print-only">{rows}</tbody>;
}

export function FactoryDispatchReportColumnLabel({ control, label }: { control: ReactNode; label: string }) {
  return (
    <>
      <span className="dispatch-print-hide">{control}</span>
      <span className="dispatch-print-only">{label}</span>
    </>
  );
}
