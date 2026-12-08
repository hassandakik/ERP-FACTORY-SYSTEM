import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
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
    onError: fail("Handover preview failed"),
  });
  const executeMutation = useMutation({
    mutationFn: async () =>
      (
        await apiRequest("POST", "/api/admin/account-migration/statement-handover/execute", {
          ...pair,
          expectedDigest: preview!.digest,
        })
      ).json() as Promise<HandoverReceipt>,
    onSuccess: (data) => {
      setReceipt(data);
      setConfirmOpen(false);
      setPreview(null);
      toast({ title: `Handover receipt #${data.handoverId} recorded` });
    },
    onError: fail("Handover failed"),
  });
  const ready = Boolean(srcCompanyId && destCompanyId && accountId && srcCompanyId !== destCompanyId);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Statement handover (protected history)</CardTitle>
        <CardDescription>
          For an account whose vouchers are protected cutover history. Original vouchers stay untouched in the source
          company; the destination receives the complete statement on a successor account (same dates, narration,
          currencies and rates), and future activity goes to the successor.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <Select
            value={accountId}
            onValueChange={(value) => {
              setAccountId(value);
              setPreview(null);
            }}
          >
            <SelectTrigger className="w-96" data-testid="select-handover-account">
              <SelectValue placeholder="Choose one account" />
            </SelectTrigger>
            <SelectContent>
              {accounts.map((account) => (
                <SelectItem key={account.id} value={String(account.id)}>
                  #{account.id} {account.code} — {account.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            disabled={!ready || previewMutation.isPending}
            onClick={() => previewMutation.mutate()}
            data-testid="button-handover-preview"
          >
            Preview handover
          </Button>
        </div>
        {preview && (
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
                Customer {preview.customer.code} {preview.customer.legalName} → {preview.customer.successorCode}
              </div>
            )}
            <div>
              Opening {preview.balance.masterOpening} (carried once, dated {preview.firstDate}) · Closing{" "}
              {preview.balance.closing} (debit positive)
            </div>
            <div>
              {preview.lineCount} statement lines in {preview.liveVoucherIds.length} vouchers ·{" "}
              {preview.protectedVoucherCount} protected · {preview.skippedVoucherIds.length} deleted/optional skipped
            </div>
            <div>
              Per currency:{" "}
              {Object.entries(preview.perCurrency)
                .map(([currency, row]) => `${currency} ${row.native} (USD ${row.base}, ${row.lines} lines)`)
                .join(" · ")}
            </div>
            {(preview.freight.tradeIds.length > 0 || preview.freight.legacyPoCount > 0) && (
              <div>
                Freight links: {preview.freight.tradeIds.length} converted trades · {preview.freight.legacyPoCount}{" "}
                legacy POs
              </div>
            )}
            <div className="font-mono text-xs text-muted-foreground">Review digest {preview.digest}</div>
            <Button variant="destructive" onClick={() => setConfirmOpen(true)} data-testid="button-handover-execute">
              Post handover
            </Button>
          </div>
        )}
        {receipt && (
          <div className="text-sm" data-testid="handover-receipt">
            Receipt #{receipt.handoverId}: successor account #{receipt.successorAccountId}
            {receipt.successorCustomerId ? `, successor customer #${receipt.successorCustomerId}` : ""},{" "}
            {receipt.pairs.length} journal pairs.
          </div>
        )}
      </CardContent>
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Post the reviewed handover?</DialogTitle>
            <DialogDescription>
              Posts the mirrored statement in {preview?.destinationCompanyName} and the matching reversals in{" "}
              {preview?.sourceCompanyName}, then deactivates the original. This cannot be repeated; if the request times
              out, check the receipts before trying again.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" disabled={executeMutation.isPending} onClick={() => executeMutation.mutate()}>
              Post handover
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
