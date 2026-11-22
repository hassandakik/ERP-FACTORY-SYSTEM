// Extracted from ./FactoryInvoiceLoadingScan.tsx
import { Card, CardContent } from "@/components/ui/card";
import type { LoadingSummaryResponse } from "@/pages/factory/factoryinvoiceloadingscan/types";

export function FactoryInvoiceLoadingScanSection1({ summary }: { summary: LoadingSummaryResponse }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <Card>
        <CardContent className="pt-5 pb-4 text-center">
          <p className="text-xs text-muted-foreground uppercase tracking-wide mb-1">Scanned</p>
          <p
            className="text-5xl font-bold text-green-600 dark:text-green-400 leading-none"
            data-testid="text-loaded-bales"
          >
            {summary.totals.alreadyLoaded}
          </p>
          <p className="text-xs text-muted-foreground mt-1">of {summary.totals.invoiceBales} bales</p>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="pt-5 pb-4 text-center">
          <p className="text-xs text-muted-foreground uppercase tracking-wide mb-1">Remaining</p>
          <p
            className={`text-5xl font-bold leading-none ${
              summary.totals.remaining === 0
                ? "text-green-600 dark:text-green-400"
                : "text-amber-600 dark:text-amber-400"
            }`}
            data-testid="text-remaining-bales"
          >
            {summary.totals.remaining}
          </p>
          <p className="text-xs text-muted-foreground mt-1">
            {summary.sessions.length} session{summary.sessions.length !== 1 ? "s" : ""}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
