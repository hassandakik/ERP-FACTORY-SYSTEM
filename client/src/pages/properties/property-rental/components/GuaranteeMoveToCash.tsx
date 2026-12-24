// Extracted from ./GuaranteeForm.tsx
import { LabelledInput, LabelledNumericInput, LabelledTextarea } from "@/components/ui/labelled-input";
import type { ClientErrorLike } from "@/lib/clientError";
import { Button } from "@/components/ui/button";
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
          : "Records guarantee received: Dr Cash Account / Cr Tenant Deposits"}
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <LabelledNumericInput
          label="Amount ($)"
          wrapperClassName=""
          step="0.01"
          value={moveAmount}
          onChange={(e) => setMoveAmount(e.target.value)}
          data-testid={`input-${testIdPrefix}-guarantee-move-amount`}
        />
        <LabelledInput
          label="Date"
          wrapperClassName=""
          type="date"
          value={moveDate}
          onChange={(e) => setMoveDate(e.target.value)}
          data-testid={`input-${testIdPrefix}-guarantee-move-date`}
        />
        <div className="sm:col-span-2">
          <AccountSearchSelect
            label={tenantPays ? "Cash account (received into)" : "Target Cash Account"}
            accounts={cashAccounts}
            value={moveAccountId}
            onChange={setMoveAccountId}
            placeholder="Select cash account…"
            testId={`select-${testIdPrefix}-guarantee-move-cash`}
          />
        </div>
        <LabelledTextarea
          label="Notes"
          wrapperClassName="sm:col-span-2"
          rows={2}
          value={moveNotes}
          onChange={(e) => setMoveNotes(e.target.value)}
          data-testid={`input-${testIdPrefix}-guarantee-move-notes`}
        />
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
