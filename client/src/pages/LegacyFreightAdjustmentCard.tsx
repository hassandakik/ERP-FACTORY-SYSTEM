import type { UseMutationResult } from "@tanstack/react-query";
import type { ClientErrorLike } from "@/lib/clientError";
import { useSaveAction } from "@/hooks/use-save-action";
import { defined } from "@shared/defined";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { intercompanyCatalog } from "@/i18n/catalog/intercompany";

type FreightPreview = {
  digest: string;
  poNumber: string;
  sequence: number;
  freightBefore: string;
  freightAfter: string;
  delta: string;
  purchaseAccountId: number;
  childCreditAccountId: number;
  receivableAccountId: number;
  successorAccountId: number;
  successorName: string;
  postingDate: string;
};

/**
 * Authorized freight change on a protected legacy PO whose parent freight
 * creditor was handed over: posts a reviewed paired adjustment (PO company and
 * Properties) instead of rewriting the protected purchase voucher.
 */
export function LegacyFreightAdjustmentCard({
  srcCompanyId,
  destCompanyId,
}: {
  srcCompanyId: string;
  destCompanyId: string;
}) {
  const { t } = useModuleTranslation(intercompanyCatalog);
  const { toast } = useToast();
  const [poId, setPoId] = useState("");
  const [freightAfter, setFreightAfter] = useState("");
  const [reason, setReason] = useState("");
  const [documentEvidence, setDocumentEvidence] = useState("");
  const [preview, setPreview] = useState<FreightPreview | null>(null);
  const body = {
    poCompanyId: Number(srcCompanyId),
    propertiesCompanyId: Number(destCompanyId),
    poId: Number(poId),
    freightAfter,
  };
  const fail = (title: string) => (err: Error) => {
    if ((err as { _handledGlobally?: boolean })?._handledGlobally) return;
    toast({ title, description: err.message, variant: "destructive" });
  };
  const previewMutation = useMutation({
    mutationFn: async () =>
      (
        await apiRequest("POST", "/api/admin/account-migration/legacy-freight-adjustment/preview", body)
      ).json() as Promise<FreightPreview>,
    onSuccess: setPreview,
    onError: fail(t("intercompany.freightPreviewFailed")),
  });
  const executeMutation = useSaveAction({
    mutationFn: async () =>
      (
        await apiRequest("POST", "/api/admin/account-migration/legacy-freight-adjustment/execute", {
          ...body,
          expectedDigest: defined(preview, "freight preview").digest,
          reason,
          documentEvidence,
        })
      ).json() as Promise<{ adjustmentId: number }>,
    success: (data) => ({ title: t("intercompany.freightAdjustmentPosted"), description: String(data.adjustmentId) }),
    onSaved: () => {
      setPreview(null);
    },
    errorTitle: t("intercompany.freightAdjustmentFailed"),
  });
  const ready = Boolean(srcCompanyId && destCompanyId && /^\d+$/.test(poId) && /^\d+(\.\d{1,2})?$/.test(freightAfter));

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("intercompany.legacyFreightAdjustment")}</CardTitle>
        <CardDescription>{t("intercompany.sourceCompanyThePo")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap gap-3">
          <Input
            className="w-32"
            placeholder={t("intercompany.poId")}
            value={poId}
            onChange={(e) => {
              setPoId(e.target.value);
              setPreview(null);
            }}
            data-testid="input-freight-po"
          />
          <Input
            className="w-40"
            placeholder={t("intercompany.newFreightUsd")}
            value={freightAfter}
            onChange={(e) => {
              setFreightAfter(e.target.value);
              setPreview(null);
            }}
            data-testid="input-freight-after"
          />
          <Button
            disabled={!ready || previewMutation.isPending}
            onClick={() => previewMutation.mutate()}
            data-testid="button-freight-preview"
          >
            {t("intercompany.preview")}
          </Button>
        </div>
        {preview && (
          <LegacyFreightPreview
            documentEvidence={documentEvidence}
            executeMutation={executeMutation}
            preview={preview}
            reason={reason}
            setDocumentEvidence={setDocumentEvidence}
            setReason={setReason}
          />
        )}
      </CardContent>
    </Card>
  );
}

function LegacyFreightPreview({
  documentEvidence,
  executeMutation,
  preview,
  reason,
  setDocumentEvidence,
  setReason,
}: {
  documentEvidence: string;
  executeMutation: UseMutationResult<{ adjustmentId: number }, ClientErrorLike, void, unknown>;
  preview: FreightPreview;
  reason: string;
  setDocumentEvidence: (value: string) => void;
  setReason: (value: string) => void;
}) {
  const { t, tNode } = useModuleTranslation(intercompanyCatalog);
  return (
    <div className="space-y-2 rounded-md border p-3 text-sm" data-testid="freight-preview">
      <div>
        {tNode("intercompany.adjustmentOn", {
          poNumber: preview.poNumber,
          sequence: preview.sequence,
          freightBefore: preview.freightBefore,
          freightAfter: preview.freightAfter,
          delta: preview.delta,
          postingDate: preview.postingDate,
        })}
      </div>
      <div>
        {tNode("intercompany.poCompanyPurchasesProperties", {
          purchaseAccountId: preview.purchaseAccountId,
          childCreditAccountId: preview.childCreditAccountId,
          receivableAccountId: preview.receivableAccountId,
          successorName: preview.successorName,
          successorAccountId: preview.successorAccountId,
        })}
      </div>
      <Input placeholder={t("intercompany.reason")} value={reason} onChange={(e) => setReason(e.target.value)} />
      <Input
        placeholder={t("intercompany.documentEvidenceInvoiceReferen")}
        value={documentEvidence}
        onChange={(e) => setDocumentEvidence(e.target.value)}
      />
      <Button
        variant="destructive"
        disabled={reason.trim().length < 5 || documentEvidence.trim().length < 5 || executeMutation.isPending}
        onClick={() => executeMutation.mutate()}
      >
        {t("intercompany.postAdjustment")}
      </Button>
    </div>
  );
}
