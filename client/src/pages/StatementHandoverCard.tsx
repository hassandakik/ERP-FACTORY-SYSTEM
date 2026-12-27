import { defined } from "@shared/defined";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useSaveAction } from "@/hooks/use-save-action";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import type { LedgerAccount } from "@shared/schema";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountsCatalog } from "@/i18n/catalog/accounts";

type CurrencyTotal = { native: string; base: string; lines: number };
type HandoverPreview = {
  digest: string;
  sourceCompanyName: string;
  destinationCompanyName: string;
  original: { id: number; code: string; name: string; accountType: string };
  successor: { code: string; name: string };
  customer: { id: number; code: string; legalName: string; successorCode: string } | null;
  balance: { kind: string; masterOpening: string; closing: string };
  perCurrency: Record<string, CurrencyTotal>;
  liveVoucherIds: number[];
  protectedVoucherCount: number;
  skippedVoucherIds: number[];
  firstDate: string;
  handoverDate: string;
  freight: { tradeIds: number[]; legacyPoCount: number };
  lineCount: number;
};
type HandoverReceipt = {
  handoverId: number;
  successorAccountId: number;
  successorCustomerId: number | null;
  pairs: unknown[];
};

/**
 * Audited statement handover for accounts whose history includes protected
 * cutover vouchers: the original keeps its vouchers, the destination gets the
 * complete mirrored statement on a successor account.
 */
export function StatementHandoverCard({
  srcCompanyId,
  destCompanyId,
  accounts,
}: {
  srcCompanyId: string;
  destCompanyId: string;
  accounts: LedgerAccount[];
}) {
  const { t, tNode } = useModuleTranslation(accountsCatalog);
  const { toast } = useToast();
  const [accountId, setAccountId] = useState("");
  const [preview, setPreview] = useState<HandoverPreview | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [receipt, setReceipt] = useState<HandoverReceipt | null>(null);
  const pair = {
    srcCompanyId: Number(srcCompanyId),
    destCompanyId: Number(destCompanyId),
    accountId: Number(accountId),
  };
  const fail = (title: string) => (err: Error) => {
    if ((err as { _handledGlobally?: boolean })?._handledGlobally) return;
    toast({ title, description: err.message, variant: "destructive" });
  };
  const previewMutation = useMutation({
    mutationFn: async () =>
      (
        await apiRequest("POST", "/api/admin/account-migration/statement-handover/preview", pair)
      ).json() as Promise<HandoverPreview>,
    onSuccess: (data) => {
      setPreview(data);
      setReceipt(null);
    },
    onError: fail(t("accounts.handoverPreviewFailed")),
  });
  const executeMutation = useSaveAction({
    mutationFn: async () =>
      (
        await apiRequest("POST", "/api/admin/account-migration/statement-handover/execute", {
          ...pair,
          expectedDigest: defined(preview, "handover preview").digest,
        })
      ).json() as Promise<HandoverReceipt>,
    success: (data) => ({ title: t("accounts.handoverReceiptRecorded"), description: String(data.handoverId) }),
    onSaved: (data) => {
      setReceipt(data);
      setConfirmOpen(false);
      setPreview(null);
    },
    errorTitle: t("accounts.handoverFailed"),
  });
  const ready = Boolean(srcCompanyId && destCompanyId && accountId && srcCompanyId !== destCompanyId);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("accounts.statementHandoverProtectedHist")}</CardTitle>
        <CardDescription>{t("accounts.forAnAccountWhose")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <UnifiedAccountPicker
            className="w-full sm:w-96"
            testId="select-handover-account"
            placeholder={t("accounts.chooseOneAccount")}
            options={accounts.map((account) => ({ value: String(account.id), name: account.name }))}
            value={accountId}
            onChange={(value) => {
              setAccountId(value);
              setPreview(null);
            }}
          />
          <Button
            disabled={!ready || previewMutation.isPending}
            onClick={() => previewMutation.mutate()}
            data-testid="button-handover-preview"
          >
            {t("accounts.previewHandover")}
          </Button>
        </div>
        {preview && <HandoverPreviewPanel preview={preview} setConfirmOpen={setConfirmOpen} />}
        {receipt && <HandoverReceiptLine receipt={receipt} />}
      </CardContent>
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("accounts.postTheReviewedHandover")}</DialogTitle>
            <DialogDescription>
              {tNode("accounts.postsTheMirroredStatement", {
                destinationCompanyName: preview?.destinationCompanyName,
                sourceCompanyName: preview?.sourceCompanyName,
              })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>
              {t("accounts.cancel")}
            </Button>
            <Button variant="destructive" disabled={executeMutation.isPending} onClick={() => executeMutation.mutate()}>
              {t("accounts.postHandover")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function HandoverReceiptLine({ receipt }: { receipt: HandoverReceipt }) {
  const { t, tNode } = useModuleTranslation(accountsCatalog);
  return (
    <div className="text-sm" data-testid="handover-receipt">
      {tNode("accounts.receiptSuccessorAccountJournal", {
        handoverId: receipt.handoverId,
        successorAccountId: receipt.successorAccountId,
        value: receipt.successorCustomerId
          ? t("accounts.successorCustomer", { successorCustomerId: receipt.successorCustomerId })
          : "",
        count: receipt.pairs.length,
      })}
    </div>
  );
}

function HandoverPreviewPanel({
  preview,
  setConfirmOpen,
}: {
  preview: HandoverPreview;
  setConfirmOpen: (open: boolean) => void;
}) {
  const { t, tNode } = useModuleTranslation(accountsCatalog);
  return (
    <div className="space-y-2 rounded-md border p-3 text-sm" data-testid="handover-preview">
      <div>
        <b>
          #{preview.original.id} {preview.original.code}
        </b>{" "}
        {preview.original.name} → {preview.destinationCompanyName} as <b>{preview.successor.code}</b>{" "}
        {preview.successor.name}
      </div>
      {preview.customer && (
        <div>
          {tNode("accounts.customer", {
            code: preview.customer.code,
            legalName: preview.customer.legalName,
            successorCode: preview.customer.successorCode,
          })}
        </div>
      )}
      <div>
        {tNode("accounts.openingCarriedOnceDated", {
          masterOpening: preview.balance.masterOpening,
          firstDate: preview.firstDate,
          closing: preview.balance.closing,
        })}
      </div>
      <div>
        {tNode("accounts.statementLinesInVouchers", {
          lineCount: preview.lineCount,
          count: preview.liveVoucherIds.length,
          protectedVoucherCount: preview.protectedVoucherCount,
          count2: preview.skippedVoucherIds.length,
        })}
      </div>
      <div>
        {t("accounts.perCurrency")}{" "}
        {Object.entries(preview.perCurrency)
          .map(([currency, row]) =>
            t("accounts.currencyHandoverRow", {
              currency,
              native: String(row.native),
              base: String(row.base),
              lines: String(row.lines),
            })
          )
          .join(" · ")}
      </div>
      {(preview.freight.tradeIds.length > 0 || preview.freight.legacyPoCount > 0) && (
        <div>
          {tNode("accounts.freightLinksConvertedTrades", {
            count: preview.freight.tradeIds.length,
            legacyPoCount: preview.freight.legacyPoCount,
          })}
        </div>
      )}
      <div className="font-mono text-xs text-muted-foreground">
        {tNode("accounts.reviewDigest", { digest: preview.digest })}
      </div>
      <Button variant="destructive" onClick={() => setConfirmOpen(true)} data-testid="button-handover-execute">
        {t("accounts.postHandover")}
      </Button>
    </div>
  );
}
