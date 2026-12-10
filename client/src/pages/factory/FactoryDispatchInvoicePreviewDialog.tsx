// Extracted from ./FactoryDispatchBatchDetail.tsx
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { FileText, AlertTriangle } from "lucide-react";
import { fmt } from "./factorydispatchbatchdetail/utils";
import type { useFactoryDispatchBatchDetailModel } from "./FactoryDispatchBatchDetailModel";
import type { deriveFactoryDispatchBatchDetailView } from "./FactoryDispatchBatchDetailModel";

export function FactoryDispatchInvoicePreviewDialog({
  bd,
  view,
}: {
  bd: ReturnType<typeof useFactoryDispatchBatchDetailModel>;
  view: ReturnType<typeof deriveFactoryDispatchBatchDetailView>;
}) {
  return (
    <Dialog open={bd.previewOpen} onOpenChange={bd.setPreviewOpen}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Invoice Preview — {view.batch.batchNumber}</DialogTitle>
          <DialogDescription>Review all dispatched bales before generating the final invoice.</DialogDescription>
        </DialogHeader>

        {bd.previewLoading ? (
          <div className="space-y-2 py-4">
            {[...Array(4)].map((_, i) => (
              <Skeleton key={i} className="h-8 w-full" />
            ))}
          </div>
        ) : bd.preview ? (
          <div className="space-y-4">
            {bd.preview.blockers.length > 0 && (
              <div className="rounded-md border border-amber-300 bg-amber-50 dark:bg-amber-950 dark:border-amber-800 p-3 space-y-1">
                <p className="text-sm font-medium flex items-center gap-1.5 text-amber-800 dark:text-amber-200">
                  <AlertTriangle className="w-4 h-4" /> Cannot generate invoice yet
                </p>
                {bd.preview.blockers.map((b, i) => (
                  <p key={i} className="text-sm text-amber-700 dark:text-amber-300">
                    {b}
                  </p>
                ))}
              </div>
            )}

            {bd.preview.proformaProgress.length > 0 && (
              <div>
                <p className="text-sm font-medium mb-2">Proforma Progress</p>
                <Table mobileLayout="cards" data-mobile-card-density="compact">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Article</TableHead>
                      <TableHead>Product</TableHead>
                      <TableHead className="text-right">Target</TableHead>
                      <TableHead className="text-right">Scanned</TableHead>
                      <TableHead className="text-right">Remaining</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {bd.preview.proformaProgress.map((p) => (
                      <TableRow key={p.articleCode}>
                        <TableCell className="font-mono text-sm">{p.articleCode}</TableCell>
                        <TableCell className="text-muted-foreground text-sm">{p.productName}</TableCell>
                        <TableCell className="text-right">{p.proformaQty}</TableCell>
                        <TableCell className="text-right">
                          <span className={p.scannedQty > p.proformaQty ? "text-amber-600 font-medium" : ""}>
                            {p.scannedQty}
                          </span>
                        </TableCell>
                        <TableCell className="text-right">
                          <span
                            className={p.remaining < 0 ? "text-amber-600" : p.remaining === 0 ? "text-green-600" : ""}
                          >
                            {p.remaining}
                          </span>
                        </TableCell>
                        <TableCell className="text-right">{fmt(p.totalAmount)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}

            <div>
              <p className="text-sm font-medium mb-2">Article Breakdown</p>
              <Table mobileLayout="cards" data-mobile-card-density="compact">
                <TableHeader>
                  <TableRow>
                    <TableHead>Article</TableHead>
                    <TableHead>Product</TableHead>
                    <TableHead className="text-right">Bales</TableHead>
                    <TableHead className="text-right">Weight (kg)</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {bd.preview.articleLines.map((a) => (
                    <TableRow key={a.articleCode}>
                      <TableCell className="font-mono text-sm">{a.articleCode}</TableCell>
                      <TableCell className="text-muted-foreground text-sm">{a.productName}</TableCell>
                      <TableCell className="text-right">{a.qty}</TableCell>
                      <TableCell className="text-right">{fmt(a.totalWeightKg)}</TableCell>
                      <TableCell className="text-right font-medium">{fmt(a.totalAmount)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <div className="flex justify-between items-center bg-muted/40 rounded-md px-4 py-3 text-sm">
              <span className="text-muted-foreground">
                {bd.preview.totals?.totalBales || 0} bales · {fmt(bd.preview.totals?.totalWeightKg || 0)} kg
              </span>
              <span className="font-bold text-base">
                {view.batch.currency} {fmt(bd.preview.totals?.grandTotal || 0)}
              </span>
            </div>

            {bd.preview.canGenerate && (
              <div className="space-y-2">
                <Label>Invoice Date</Label>
                <Input
                  type="date"
                  value={bd.invoiceDate}
                  onChange={(e) => bd.setInvoiceDate(e.target.value)}
                  data-testid="input-invoice-date"
                />
              </div>
            )}
          </div>
        ) : null}

        <DialogFooter>
          <Button variant="outline" onClick={() => bd.setPreviewOpen(false)}>
            Close
          </Button>
          {bd.recordChanges.allowed && bd.preview?.canGenerate && (
            <Button
              onClick={() => bd.setGenerateOpen(true)}
              disabled={!bd.preview.canGenerate}
              data-testid="button-generate-invoice-from-preview"
            >
              <FileText className="w-4 h-4 mr-1.5" /> Generate Invoice
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
