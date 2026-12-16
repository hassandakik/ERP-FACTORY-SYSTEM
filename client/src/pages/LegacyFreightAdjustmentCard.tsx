import { defined } from "@shared/defined";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";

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
    onError: fail("Freight preview failed"),
  });
  const executeMutation = useMutation({
    mutationFn: async () =>
      (
        await apiRequest("POST", "/api/admin/account-migration/legacy-freight-adjustment/execute", {
          ...body,
          expectedDigest: defined(preview, "freight preview").digest,
          reason,
          documentEvidence,
        })
      ).json() as Promise<{ adjustmentId: number }>,
    onSuccess: (data) => {
      setPreview(null);
      toast({ title: "Freight adjustment posted", description: String(data.adjustmentId) });
    },
    onError: fail("Freight adjustment failed"),
  });
  const ready = Boolean(srcCompanyId && destCompanyId && /^\d+$/.test(poId) && /^\d+(\.\d{1,2})?$/.test(freightAfter));

  return (
    <Card>
      <CardHeader>
        <CardTitle>Legacy freight adjustment</CardTitle>
        <CardDescription>
          Source company = the PO's company, destination = Properties. The original PO voucher is not changed.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap gap-3">
          <Input
            className="w-32"
            placeholder="PO id"
            value={poId}
            onChange={(e) => {
              setPoId(e.target.value);
              setPreview(null);
            }}
            data-testid="input-freight-po"
          />
          <Input
            className="w-40"
            placeholder="New freight (USD)"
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
            Preview
          </Button>
        </div>
        {preview && (
          <div className="space-y-2 rounded-md border p-3 text-sm" data-testid="freight-preview">
            <div>
              {preview.poNumber} adjustment #{preview.sequence}: {preview.freightBefore} → {preview.freightAfter} (Δ{" "}
              {preview.delta}) on {preview.postingDate}
            </div>
            <div>
              PO company: purchases #{preview.purchaseAccountId} / Properties credit #{preview.childCreditAccountId} ·
              Properties: receivable #{preview.receivableAccountId} / {preview.successorName} #
              {preview.successorAccountId}
            </div>
            <Input placeholder="Reason" value={reason} onChange={(e) => setReason(e.target.value)} />
            <Input
              placeholder="Document evidence (invoice reference)"
              value={documentEvidence}
              onChange={(e) => setDocumentEvidence(e.target.value)}
            />
            <Button
              variant="destructive"
              disabled={reason.trim().length < 5 || documentEvidence.trim().length < 5 || executeMutation.isPending}
              onClick={() => executeMutation.mutate()}
            >
              Post adjustment
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
