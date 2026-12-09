// Extracted from ./GuaranteeForm.tsx
import type { ClientErrorLike } from "@/lib/clientError";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { CashAccount } from "../types";
import { AccountSearchSelect } from "./AccountSearchSelect";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { UseMutationResult } from "@tanstack/react-query";

export function GuaranteePostToStatement({
  tenantPays,
  postAmount,
  setPostAmount,
  testIdPrefix,
  postDate,
  setPostDate,
  cashAccounts,
  postAccountId,
  setPostAccountId,
  postNotes,
  setPostNotes,
  post,
}: {
  tenantPays: boolean;
  postAmount: string;
  setPostAmount: Dispatch<SetStateAction<string>>;
  testIdPrefix: string;
  postDate: string;
  setPostDate: Dispatch<SetStateAction<string>>;
  cashAccounts: CashAccount[];
  postAccountId: string;
  setPostAccountId: Dispatch<SetStateAction<string>>;
  postNotes: string;
  setPostNotes: Dispatch<SetStateAction<string>>;
  post: UseMutationResult<Response, ClientErrorLike, void, unknown>;
}) {
  return (
    <div className="border rounded-md p-3 space-y-3">
      <p className="text-sm font-semibold">{tenantPays ? "Post Guarantee Paid" : "Post Guarantee to Statement"}</p>
      <p className="text-xs text-muted-foreground">
        {tenantPays ? (
          <>
            Records guarantee paid out: Dr Security Deposits Paid / Cr Cash.{" "}
            <span className="font-medium text-amber-600 dark:text-amber-400">
              Select an account to create an accounting entry — without an account only the status badge is updated.
            </span>
          </>
        ) : (
          <>
            Records guarantee received: Dr Cash / Cr Tenant Deposits.{" "}
            <span className="font-medium text-amber-600 dark:text-amber-400">
              Select an account to create an accounting entry — without an account only the status badge is updated.
            </span>
          </>
        )}
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <Label>Amount ($)</Label>
          <NumericInput
            step="0.01"
            value={postAmount}
            onChange={(e) => setPostAmount(e.target.value)}
            data-testid={`input-${testIdPrefix}-guarantee-post`}
          />
        </div>
        <div>
          <Label>Date</Label>
          <Input
            type="date"
            value={postDate}
            onChange={(e) => setPostDate(e.target.value)}
            data-testid={`input-${testIdPrefix}-guarantee-date`}
          />
        </div>
        <div className="sm:col-span-2">
          <Label>{tenantPays ? "Cash account (paid from)" : "Account (where deposit is held)"}</Label>
          <AccountSearchSelect
            accounts={cashAccounts}
            value={postAccountId}
            onChange={setPostAccountId}
            placeholder="Select account…"
            testId={`select-${testIdPrefix}-guarantee-cash`}
          />
        </div>
        <div className="sm:col-span-2">
          <Label>Notes</Label>
          <Textarea
            rows={2}
            value={postNotes}
            onChange={(e) => setPostNotes(e.target.value)}
            data-testid={`input-${testIdPrefix}-guarantee-notes`}
          />
        </div>
      </div>
      <div className="flex justify-end">
        <Button
          onClick={() => post.mutate()}
          disabled={!postAmount || post.isPending}
          data-testid={`button-${testIdPrefix}-post-guarantee`}
        >
          {post.isPending ? "Posting…" : "Post to Statement"}
        </Button>
      </div>
    </div>
  );
}
