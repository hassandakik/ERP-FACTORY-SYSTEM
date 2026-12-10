// Extracted from ./FactoryDispatchBatchScanSummary.tsx: the proforma target per article.
import { memo } from "react";
import { CheckCircle, AlertTriangle } from "lucide-react";

export type DispatchRideProformaProgress = {
  articleCode: string;
  productName: string;
  proformaQty: number;
  scannedQty: number;
  remaining: number;
  isOver: boolean;
};

/** Memoised on the progress derived per server response, so scan-field typing skips it. */
export const FactoryDispatchBatchScanProformaSidebar = memo(function FactoryDispatchBatchScanProformaSidebar({
  proformaProgress,
  proformaName,
}: {
  proformaProgress: DispatchRideProformaProgress[];
  proformaName: string | undefined;
}) {
  if (proformaProgress.length === 0) return null;
  return (
    <div
      className="flex max-h-[min(40dvh,22rem)] w-full shrink-0 flex-col overflow-hidden border-t lg:max-h-none lg:w-56 lg:border-l lg:border-t-0"
      data-testid="dispatch-scan-proforma-progress"
    >
      <div className="px-3 py-2 border-b">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Proforma</p>
        <p className="mt-0.5 wrap-break-word text-xs text-muted-foreground">{proformaName}</p>
      </div>
      <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
        {proformaProgress.map((p) => (
          <div
            key={p.articleCode}
            className={`rounded-md p-2 text-xs border ${
              p.isOver
                ? "border-amber-300 bg-amber-50 dark:bg-amber-950 dark:border-amber-800"
                : p.remaining === 0
                  ? "border-green-300 bg-green-50 dark:bg-green-950 dark:border-green-800"
                  : "border-border bg-muted/30"
            }`}
            data-testid={`sidebar-progress-${p.articleCode}`}
          >
            <p className="break-all font-mono font-semibold">{p.articleCode}</p>
            <p className="truncate text-xs text-muted-foreground">{p.productName}</p>
            <div className="flex justify-between mt-1">
              <span className="text-muted-foreground">Target</span>
              <span>{p.proformaQty}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Scanned</span>
              <span
                className={
                  p.isOver
                    ? "text-amber-600 font-semibold"
                    : p.remaining === 0
                      ? "text-green-600 font-semibold"
                      : "font-semibold"
                }
              >
                {p.scannedQty}
              </span>
            </div>
            {p.isOver && (
              <p className="text-amber-600 mt-0.5 flex items-center gap-0.5">
                <AlertTriangle className="w-3 h-3" /> +{p.scannedQty - p.proformaQty} over
              </p>
            )}
            {p.remaining > 0 && <p className="text-muted-foreground mt-0.5">{p.remaining} remaining</p>}
            {p.remaining === 0 && !p.isOver && (
              <p className="text-green-600 mt-0.5 flex items-center gap-0.5">
                <CheckCircle className="w-3 h-3" /> Done
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
});
