// Extracted from ./FactoryPendingInvoiceVerify.tsx
import { Button } from "@/components/ui/button";
import { LoadingState } from "@/components/ui/page-state";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { fmtNum } from "./factorypendinginvoiceverify/utils";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";

export function FactoryPendingInvoiceProformaDialog({
  showViewProformaDialog,
  setShowViewProformaDialog,
  activeProformaName,
  activeProformaId,
  viewedMasterProforma,
  proformaLines,
}: {
  showViewProformaDialog: boolean;
  setShowViewProformaDialog: Dispatch<SetStateAction<boolean>>;
  activeProformaName: string | null;
  activeProformaId: number | null;
  viewedMasterProforma:
    | {
        name: string;
        lines: Array<{ articleCode: string; productName: string; quantity: number; pricePerBale: string }>;
      }
    | undefined;
  proformaLines: { articleCode: string; productName: string; quantity: number; pricePerBale: string }[];
}) {
  return (
    <Dialog open={showViewProformaDialog} onOpenChange={setShowViewProformaDialog}>
      <DialogContent className="max-w-lg" data-testid="dialog-view-proforma">
        <DialogHeader>
          <DialogTitle>{activeProformaName ? `Proforma: ${activeProformaName}` : "Linked Proforma"}</DialogTitle>
        </DialogHeader>
        {!activeProformaId ? (
          <p className="text-sm text-muted-foreground italic" data-testid="text-no-proforma-linked">
            No proforma is linked to this order.
          </p>
        ) : !viewedMasterProforma ? (
          <LoadingState title="Loading original proforma..." />
        ) : proformaLines.length === 0 ? (
          <p className="text-sm text-muted-foreground italic" data-testid="text-proforma-no-lines">
            This proforma has no lines.
          </p>
        ) : (
          <div className="overflow-auto max-h-[60vh] max-sm:max-h-none max-sm:overflow-visible">
            <Table mobileLayout="cards" data-testid="table-view-proforma">
              <TableHeader>
                <TableRow>
                  <TableHead>Article</TableHead>
                  <TableHead>Product</TableHead>
                  <TableHead className="text-right">Expected Qty</TableHead>
                  <TableHead className="text-right">Price / Bale</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {proformaLines.map((line, idx) => (
                  <TableRow key={idx} data-testid={`row-view-proforma-${line.articleCode}`}>
                    <TableCell className="font-mono text-sm">{line.articleCode}</TableCell>
                    <TableCell className="text-sm">{line.productName}</TableCell>
                    <TableCell className="text-right text-sm">{line.quantity}</TableCell>
                    <TableCell className="text-right text-sm font-medium">
                      ${fmtNum(parseFloat(line.pricePerBale) || 0)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        <div className="flex justify-end">
          <Button
            variant="outline"
            onClick={() => setShowViewProformaDialog(false)}
            data-testid="button-close-view-proforma"
          >
            Close
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
