import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormSelectField } from "@/components/form-dialog/FormDialogFields";
import { requiredChoice } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { DollarSign, HandCoins, Calendar, User } from "lucide-react";
import { z } from "zod";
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

const uploadDocSchema = z.object({ docTypeId: requiredChoice() });

export function ContainerUploadDocDialog({ m }: { m: ContainerDetailErpViewModel }) {
  const form = useFormDialogForm(uploadDocSchema, { docTypeId: "" });
  const docTypeOptions = (m.docsData?.docTypes || []).map((dt) => ({
    value: String(dt.id),
    label: (
      <>
        {dt.label}
        {dt.isRequired ? " *" : ""}
      </>
    ),
  }));
  return (
    <FormDialog
      open={m.showUploadDialog}
      onOpenChange={m.setShowUploadDialog}
      form={form}
      title="Upload Document"
      description="Upload a document for this container"
      resetValues={() => ({ docTypeId: m.uploadDocTypeId })}
      onSubmit={async (values) => {
        if (m.uploadFile)
          await m.uploadDocMutation.mutateAsync({ docTypeId: Number(values.docTypeId), file: m.uploadFile });
      }}
      pending={m.uploadDocMutation.isPending}
      submitDisabled={!m.uploadFile}
      submitLabel="Upload"
      pendingLabel="Uploading..."
      otherErrors="caller"
      contentTestId="dialog-upload-doc"
      cancelTestId="button-cancel-upload"
      submitTestId="button-submit-upload"
    >
      <FormSelectField
        control={form.control}
        name="docTypeId"
        label="Document Type"
        placeholder="Select document type"
        options={docTypeOptions}
        onValueChange={m.setUploadDocTypeId}
        testId="select-doc-type"
      />
      <div>
        <label className="text-sm font-medium">File</label>
        <Input
          type="file"
          ref={m.fileInputRef}
          onChange={(e) => m.setUploadFile(e.target.files?.[0] || null)}
          data-testid="input-doc-file"
        />
      </div>
    </FormDialog>
  );
}
