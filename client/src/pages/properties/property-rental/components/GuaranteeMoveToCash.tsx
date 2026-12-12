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

export function GuaranteeMoveToCash({
  tenantPays,
  moveAmount,
  setMoveAmount,
  testIdPrefix,
  moveDate,
  setMoveDate,
  cashAccounts,
  moveAccountId,
  setMoveAccountId,
  moveNotes,
  setMoveNotes,
  moveToCash,
}: {
  tenantPays: boolean;
  moveAmount: string;
  setMoveAmount: Dispatch<SetStateAction<string>>;
  testIdPrefix: string;
  moveDate: string;
  setMoveDate: Dispatch<SetStateAction<string>>;
  cashAccounts: CashAccount[];
  moveAccountId: string;
  setMoveAccountId: Dispatch<SetStateAction<string>>;
  moveNotes: string;
  setMoveNotes: Dispatch<SetStateAction<string>>;
  moveToCash: UseMutationResult<Response, ClientErrorLike, void, unknown>;
}) {
  return (
    <div className="border rounded-md p-3 space-y-3">
      <p className="text-sm font-semibold">{tenantPays ? "Recover Guarantee" : "Move Guarantee to Cash"}</p>
      <p className="text-xs text-muted-foreground">
        {tenantPays
          ? "Recovers guarantee returned by landlord: Dr Cash / Cr Security Deposits Paid"
          : "Releases guarantee from Tenant Deposits: Dr Tenant Deposits / Cr Cash Account"}
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <Label>Amount ($)</Label>
          <NumericInput
            step="0.01"
            value={moveAmount}
            onChange={(e) => setMoveAmount(e.target.value)}
            data-testid={`input-${testIdPrefix}-guarantee-move-amount`}
          />
        </div>
        <div>
          <Label>Date</Label>
          <Input
            type="date"
            value={moveDate}
            onChange={(e) => setMoveDate(e.target.value)}
            data-testid={`input-${testIdPrefix}-guarantee-move-date`}
          />
        </div>
        <div className="sm:col-span-2">
          <Label>{tenantPays ? "Cash account (received into)" : "Target Cash Account"}</Label>
          <AccountSearchSelect
            accounts={cashAccounts}
            value={moveAccountId}
            onChange={setMoveAccountId}
            placeholder="Select cash account…"
            testId={`select-${testIdPrefix}-guarantee-move-cash`}
          />
        </div>
        <div className="sm:col-span-2">
          <Label>Notes</Label>
          <Textarea
            rows={2}
            value={moveNotes}
            onChange={(e) => setMoveNotes(e.target.value)}
            data-testid={`input-${testIdPrefix}-guarantee-move-notes`}
          />
        </div>
      </div>
      <div className="flex justify-end">
        <Button
          onClick={() => moveToCash.mutate()}
          disabled={!moveAmount || !moveAccountId || moveToCash.isPending}
          data-testid={`button-${testIdPrefix}-guarantee-move-cash`}
        >
          {moveToCash.isPending
            ? tenantPays
              ? "Recovering…"
              : "Moving…"
            : tenantPays
              ? "Recover to Cash"
              : "Move to Cash"}
        </Button>
      </div>
    </div>
  );
}
