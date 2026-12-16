import { useState } from "react";
// Extracted from ./AdvancesTabDialogSection.tsx
import { confirmAction } from "@/components/ConfirmHost";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TabsContent } from "@/components/ui/tabs";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { useAdvancesTabState } from "./useAdvancesTabState";
import { voidAsync } from "@/lib/voidAsync";

export function AdvancesTabTabsContentSection({
  deductionsLoading,
  deleteWorkerDeductionMutation,
  formatAmount,
  formatDisplayDate,
  recordChanges,
  setAddWorkerDeductionDialogOpen,
  workerDeductions,
}: Pick<
  ReturnType<typeof useAdvancesTabState>,
  | "deductionsLoading"
  | "deleteWorkerDeductionMutation"
  | "formatAmount"
  | "formatDisplayDate"
  | "recordChanges"
  | "setAddWorkerDeductionDialogOpen"
  | "workerDeductions"
>) {
  const [deductionPage, setDeductionPage] = useState(1);
  const deductionPages = Math.max(1, Math.ceil(workerDeductions.length / 100));
  const activeDeductionPage = Math.min(deductionPage, deductionPages);
  return (
    <TabsContent value="worker-deductions" className="pt-4 space-y-4">
      {recordChanges.allowed && (
        <div className="flex justify-end">
          <Button onClick={() => setAddWorkerDeductionDialogOpen(true)} data-testid="button-add-worker-deduction">
            <Plus className="me-2 h-4 w-4" />
            Add Deduction
          </Button>
        </div>
      )}
      {deductionsLoading ? (
        <div className="flex items-center justify-center p-12">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <div className="border rounded-md">
          <Table mobileLayout="cards">
            <TableHeader>
              <TableRow>
                <TableHead>Worker</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Reason</TableHead>
                <TableHead className="text-end">Amount</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-end">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {workerDeductions.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                    No worker deductions recorded
                  </TableCell>
                </TableRow>
              ) : (
                workerDeductions
                  .slice((activeDeductionPage - 1) * 100, activeDeductionPage * 100)
                  .map((d) => (
                    <WorkerDeductionRow
                      key={d.id}
                      d={d}
                      ctx={{ deleteWorkerDeductionMutation, formatAmount, formatDisplayDate, recordChanges }}
                    />
                  ))
              )}
            </TableBody>
          </Table>
        </div>
      )}
      {!deductionsLoading && (
        <DeductionPager
          total={workerDeductions.length}
          activeDeductionPage={activeDeductionPage}
          deductionPages={deductionPages}
          setDeductionPage={setDeductionPage}
        />
      )}
    </TabsContent>
  );
}

function DeductionPager({
  total,
  activeDeductionPage,
  deductionPages,
  setDeductionPage,
}: {
  total: number;
  activeDeductionPage: number;
  deductionPages: number;
  setDeductionPage: (page: number) => void;
}) {
  return (
    <div className="flex flex-wrap justify-between items-center gap-2 text-xs text-muted-foreground">
      <span>
        {total} deductions · Page {activeDeductionPage} / {deductionPages}
      </span>
      <div className="flex gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={activeDeductionPage <= 1}
          onClick={() => setDeductionPage(activeDeductionPage - 1)}
        >
          Previous
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={activeDeductionPage >= deductionPages}
          onClick={() => setDeductionPage(activeDeductionPage + 1)}
        >
          Next
        </Button>
      </div>
    </div>
  );
}

type AdvancesState = ReturnType<typeof useAdvancesTabState>;
type DeductionRowContext = Pick<
  AdvancesState,
  "deleteWorkerDeductionMutation" | "formatAmount" | "formatDisplayDate" | "recordChanges"
>;

function WorkerDeductionRow({ d, ctx }: { d: AdvancesState["workerDeductions"][number]; ctx: DeductionRowContext }) {
  const { deleteWorkerDeductionMutation, formatAmount, formatDisplayDate, recordChanges } = ctx;
  return (
    <TableRow>
      <TableCell>
        <span className="font-medium">{d.workerName || `Worker #${d.workerId}`}</span>
      </TableCell>
      <TableCell className="text-muted-foreground text-sm">
        {d.deductionDate ? formatDisplayDate(d.deductionDate) : "—"}
      </TableCell>
      <TableCell className="text-sm text-muted-foreground max-w-[200px] truncate">{d.reason || "—"}</TableCell>
      <TableCell className="text-end font-mono font-bold text-destructive-soft-foreground">
        {formatAmount(parseFloat(d.amount || "0"))}
      </TableCell>
      <TableCell>
        {d.applied ? (
          <Badge variant="success">Paid</Badge>
        ) : (
          <Badge variant="outline" className="border-warning text-warning-soft-foreground">
            Pending
          </Badge>
        )}
      </TableCell>
      <TableCell className="text-end">
        {recordChanges.allowed && (
          <Button
            aria-label="Delete"
            size="icon"
            variant="ghost"
            className="text-destructive"
            disabled={deleteWorkerDeductionMutation.isPending}
            onClick={voidAsync(async () => {
              if (
                await confirmAction({
                  title: `Delete this deduction of ${formatAmount(parseFloat(d.amount || "0"))} for ${d.workerName || "this worker"}?`,
                  tone: "destructive",
                })
              ) {
                deleteWorkerDeductionMutation.mutate({ workerId: d.workerId, deductionId: d.id });
              }
            })}
            data-testid={`button-delete-deduction-${d.id}`}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        )}
      </TableCell>
    </TableRow>
  );
}
