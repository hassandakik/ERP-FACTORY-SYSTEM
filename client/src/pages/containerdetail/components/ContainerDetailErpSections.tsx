import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DollarSign, HandCoins, Calendar, User } from "lucide-react";
import type { ContainerDetailErpViewModel, ContainerErpView } from "./ContainerDetailErpViewModel";

// Extracted from ./ContainerDetailErpView.tsx: sold-container card, linked receipt cost
// breakdown and document upload dialog.
export function ContainerSoldCard({
  m,
  containerSale,
}: {
  m: ContainerDetailErpViewModel;
  containerSale: NonNullable<ContainerDetailErpViewModel["containerSale"]>;
}) {
  return (
    <Card className="border-success">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <HandCoins className="h-5 w-5 text-success-soft-foreground" />
          Container Sold
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex items-center gap-2">
          <User className="h-4 w-4 text-muted-foreground" />
          <div>
            <p className="text-sm text-muted-foreground">Sold to</p>
            <p className="font-semibold" data-testid="text-sale-customer">
              {m.saleCustomer?.legalName || "Unknown Customer"}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Calendar className="h-4 w-4 text-muted-foreground" />
          <div>
            <p className="text-sm text-muted-foreground">Sale Date</p>
            <p className="font-semibold" data-testid="text-sale-date">
              {m.formatDisplayDate(containerSale.saleDate)}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <DollarSign className="h-4 w-4 text-muted-foreground" />
          <div>
            <p className="text-sm text-muted-foreground">Sale Price</p>
            <p className="font-semibold" data-testid="text-sale-price">
              {m.formatAmount(containerSale.containerCost)}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <DollarSign className="h-4 w-4 text-muted-foreground" />
          <div>
            <p className="text-sm text-muted-foreground">Commission</p>
            <p className="font-semibold" data-testid="text-sale-commission">
              {m.formatAmount(containerSale.commission)}
            </p>
          </div>
        </div>
        <div className="pt-2 border-t">
          <p className="text-sm text-muted-foreground">Total Amount</p>
          <p className="text-xl font-bold" data-testid="text-sale-total">
            {m.formatAmount(containerSale.totalAmount)}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

export function LinkedReceivedCostCard({
  m,
  v,
  received,
}: {
  m: ContainerDetailErpViewModel;
  v: ContainerErpView;
  received: NonNullable<NonNullable<ContainerDetailErpViewModel["linkedTrade"]>["received"]>;
}) {
  return (
    <div className="rounded-lg border p-3 space-y-1 text-sm">
      <div className="flex justify-between">
        <span>Confirmed Properties purchase</span>
        <span>{m.formatAmount(Number(received.landedCost ?? v.grandTotal))}</span>
      </div>
      <div className="flex justify-between">
        <span>Local offload charges</span>
        <span>{m.formatAmount(Number(received.localChargeTotal))}</span>
      </div>
      <div className="flex justify-between font-semibold">
        <span>Received inventory cost</span>
        <span>{m.formatAmount(Number(received.landedCost ?? v.grandTotal) + Number(received.localChargeTotal))}</span>
      </div>
      {received.localChargeVoucherId && (
        <p className="text-muted-foreground">
          Local charges posted as payments (first voucher #{received.localChargeVoucherId})
        </p>
      )}
    </div>
  );
}

export function ContainerUploadDocDialog({ m }: { m: ContainerDetailErpViewModel }) {
  return (
    <Dialog open={m.showUploadDialog} onOpenChange={m.setShowUploadDialog}>
      <DialogContent data-testid="dialog-upload-doc">
        <DialogHeader>
          <DialogTitle>Upload Document</DialogTitle>
          <DialogDescription>Upload a document for this container</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <label className="text-sm font-medium">Document Type</label>
            <Select value={m.uploadDocTypeId} onValueChange={m.setUploadDocTypeId}>
              <SelectTrigger data-testid="select-doc-type">
                <SelectValue placeholder="Select document type" />
              </SelectTrigger>
              <SelectContent>
                {(m.docsData?.docTypes || []).map((dt) => (
                  <SelectItem key={dt.id} value={String(dt.id)}>
                    {dt.label}
                    {dt.isRequired ? " *" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <label className="text-sm font-medium">File</label>
            <Input
              type="file"
              ref={m.fileInputRef}
              onChange={(e) => m.setUploadFile(e.target.files?.[0] || null)}
              data-testid="input-doc-file"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => m.setShowUploadDialog(false)} data-testid="button-cancel-upload">
              Cancel
            </Button>
            <Button
              disabled={!m.uploadDocTypeId || !m.uploadFile || m.uploadDocMutation.isPending}
              onClick={() => {
                if (m.uploadFile)
                  m.uploadDocMutation.mutate({ docTypeId: Number(m.uploadDocTypeId), file: m.uploadFile });
              }}
              data-testid="button-submit-upload"
            >
              {m.uploadDocMutation.isPending ? "Uploading..." : "Upload"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
