import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
// Extracted from ./FactoryWorkerDetailTabs.tsx
import { Banknote } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import type { useFactoryWorkerDetailViewTabs } from "./useFactoryWorkerDetailViewTabs";
import type { FactoryWorkerDetailModelProps } from "./FactoryWorkerDetailView";

export function FactoryWorkerAdvancesHistoryTab({
  model,
}: {
  model: {
    model: FactoryWorkerDetailModelProps["model"];
    tabs: ReturnType<typeof useFactoryWorkerDetailViewTabs>;
    infoRow: (label: string, value: string | number | null | undefined, testId?: string) => React.ReactNode;
    worker: NonNullable<FactoryWorkerDetailModelProps["model"]["worker"]>;
  }["model"];
}) {
  const fmtNum = useDisplayUsdFormatter();
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm flex items-center gap-2">
          <Banknote className="h-4 w-4" />
          Advances Given
        </CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        {model.advancesLoading ? (
          <div className="p-4 space-y-2">
            {Array.from({ length: 2 }).map((_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : !model.workerAdvances?.length ? (
          <div className="text-center py-8 text-muted-foreground">
            <p className="text-sm">No advances given</p>
          </div>
        ) : (
          <div className="table-responsive">
            <Table mobileLayout="cards">
              <TableHeader className="sticky top-0 z-30 bg-background">
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead className="text-end">Amount</TableHead>
                  <TableHead className="text-end">Remaining</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Notes</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {model.workerAdvances.map((adv) => (
                  <TableRow key={adv.id} data-testid={`row-statement-advance-${adv.id}`}>
                    <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                      {model.formatDate(adv.advanceDate)}
                    </TableCell>
                    <TableCell className="text-end font-mono text-sm">{fmtNum(adv.amount)}</TableCell>
                    <TableCell className="text-end font-mono text-sm">{fmtNum(adv.remainingBalance)}</TableCell>
                    <TableCell>
                      <Badge variant="secondary" className="text-xs">
                        {adv.repaymentType === "manual_repayment" ? "Loan" : "Salary Deduction"}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant={adv.fullyPaid ? "outline" : "default"} className="text-xs">
                        {adv.fullyPaid ? "Repaid" : "Outstanding"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground max-w-xs truncate">
                      {adv.notes || "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
