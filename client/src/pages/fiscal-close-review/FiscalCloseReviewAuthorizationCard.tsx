// Extracted from ./FiscalCloseReview.tsx
import { LabelledInput } from "@/components/ui/labelled-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import type { ReviewKind } from "./FiscalCloseReviewTypes";
import { SelectContent, SelectItem, SelectTrigger, SelectValue, Select } from "@/components/ui/select";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { Readiness } from "@/pages/fiscal-close-review/FiscalCloseReviewTypes";
import type { useFiscalCloseReviewState } from "./useFiscalCloseReviewState";
import type { UseMutationResult } from "@tanstack/react-query";

// Phase 15 never authorizes new GL posting; certification is separate.
const UNIFIED_FINANCIAL_POSTING_CERTIFIED = false;

export function FiscalCloseReviewAuthorizationCard({
  reviewKind,
  setReviewKind,
  note,
  setNote,
  data,
  signoff,
  hasCurrent,
  archiveReason,
  setArchiveReason,
  revoke,
  closeNote,
  setCloseNote,
  confirmText,
  setConfirmText,
  closeMutation,
}: {
  reviewKind: ReviewKind;
  setReviewKind: Dispatch<SetStateAction<ReviewKind>>;
  note: string;
  setNote: Dispatch<SetStateAction<string>>;
  data: Readiness;
  signoff: ReturnType<typeof useFiscalCloseReviewState>["signoff"];
  hasCurrent: {
    id: number;
    kind: ReviewKind;
    reviewerId: string;
    reviewerName: string;
    reviewedAt: string;
    note: string;
    current: boolean;
  }[];
  archiveReason: string;
  setArchiveReason: Dispatch<SetStateAction<string>>;
  revoke: ReturnType<typeof useFiscalCloseReviewState>["revoke"];
  closeNote: string;
  setCloseNote: Dispatch<SetStateAction<string>>;
  confirmText: string;
  setConfirmText: Dispatch<SetStateAction<string>>;
  closeMutation: UseMutationResult<{ closingVoucherId: number }, Error, void, unknown>;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Separate Accounting and Owner authorization</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm">
          Accounting reviewers must use an Admin or Developer account. Final ownership review must be signed by a
          different user with the Owner role. Changing the posted evidence invalidates the prior fingerprint. A valid
          signoff is not itself a closing journal.
        </p>
        <div className="grid sm:grid-cols-3 gap-3">
          <div>
            <Label>Review capacity</Label>
            <Select value={reviewKind} onValueChange={(value) => setReviewKind(value as ReviewKind)}>
              <SelectTrigger className="h-10 w-full" aria-label="Review capacity">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ACCOUNTING">Accounting review (Admin/Developer)</SelectItem>
                <SelectItem value="OWNER">Owner approval (Owner)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <LabelledInput
            wrapperClassName="sm:col-span-2"
            label="Review evidence / explanation"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Describe reviewed balances and outstanding cautions"
          />
        </div>
        <Button
          disabled={
            !data.eligibleForSignoff ||
            note.trim().length < 10 ||
            signoff.isPending ||
            hasCurrent.some((s) => s.kind === reviewKind)
          }
          onClick={() => signoff.mutate()}
        >
          Sign current source fingerprint
        </Button>
        {data.signoffs.map((item) => (
          <div key={item.id} className="border-b pb-3 space-y-1">
            <div className="text-sm font-medium">
              {item.kind} · {item.reviewerName} ({item.reviewedAt})
            </div>
            <div className="text-xs text-muted-foreground">
              {item.current ? "Valid for current source hash" : "Revoked or superseded by changed source evidence"}
            </div>
            <p className="text-sm">{item.note}</p>
            {item.current && (
              <div className="flex gap-2 flex-wrap items-center">
                <Input
                  className="max-w-xs"
                  value={archiveReason}
                  onChange={(e) => setArchiveReason(e.target.value)}
                  aria-label="Reason to revoke signed review (Owner only)"
                  placeholder="Reason to revoke signed review (Owner only)"
                />
                <Button
                  size="sm"
                  variant="outline"
                  disabled={archiveReason.trim().length < 10 || revoke.isPending}
                  onClick={() => revoke.mutate(item.id)}
                >
                  Revoke signoff
                </Button>
              </div>
            )}
          </div>
        ))}
        <div className="border-t pt-4 space-y-3">
          <p className="font-semibold">Owner-confirmed reviewed fiscal close</p>
          <p className="text-sm text-muted-foreground">
            This is a real posting action, not a preview. It invokes the existing fiscal-period closing engine in the
            same transaction as its review evidence. It requires all readiness checks and two distinct current signoffs.
          </p>
          <LabelledInput
            wrapperClassName=""
            label="Optional closing journal note"
            value={closeNote}
            onChange={(e) => setCloseNote(e.target.value)}
            placeholder="Financial closing reference"
          />
          <LabelledInput
            wrapperClassName=""
            label={`Type CLOSE ${data.periodEndDate} to confirm`}
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            placeholder={"CLOSE " + data.periodEndDate}
          />
          <p className="text-sm text-destructive">
            Phase 15 safety lock: this new reviewed fiscal journal-posting path remains disabled until independent
            Claude and finance certification. Readiness and approvals alone do not unlock voucher posting.
          </p>
          <Button
            disabled={
              !UNIFIED_FINANCIAL_POSTING_CERTIFIED ||
              !data.reviewedCloseReady ||
              confirmText !== "CLOSE " + data.periodEndDate ||
              closeMutation.isPending
            }
            onClick={() => closeMutation.mutate()}
          >
            Reviewed closing locked — pending certification
          </Button>
          <p className="text-xs text-muted-foreground">
            This reviewed path does not reopen closed periods and does not replace the separately authorized legacy
            fiscal close/reopen screens.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
