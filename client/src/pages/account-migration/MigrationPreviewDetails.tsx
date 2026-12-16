// Extracted from ./AccountMigration.tsx
import { CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { fmtSigned } from "./AccountMultiSelect";
import { AccountPreviewRow } from "./AccountPreviewRow";
import { useAccountMigrationState } from "./useAccountMigrationState";

export function MigrationPreviewDetails({
  preview,
  setConfirmOpen,
}: { preview: NonNullable<ReturnType<typeof useAccountMigrationState>["preview"]> } & Pick<
  ReturnType<typeof useAccountMigrationState>,
  "setConfirmOpen"
>) {
  return (
    <CardContent className="space-y-4">
      <div className="grid gap-3 md:grid-cols-3">
        <div className="rounded-md border p-3">
          <p className="text-xs text-muted-foreground">Accounts</p>
          <p className="text-xl font-semibold">{preview.accounts.length}</p>
        </div>
        <div className="rounded-md border p-3">
          <p className="text-xs text-muted-foreground">Posted entries</p>
          <p className="text-xl font-semibold">{preview.grandTotalEntries}</p>
          {preview.grandHistoryEntries !== preview.grandTotalEntries && (
            <p className="text-xs text-muted-foreground">{preview.grandHistoryEntries} historical entries in total</p>
          )}
        </div>
        <div className="rounded-md border p-3">
          <p className="text-xs text-muted-foreground">Closing balance to transfer</p>
          <p className="text-xl font-semibold font-mono">{fmtSigned(preview.grandClosing)}</p>
        </div>
      </div>
      {preview.freightHandover && (
        <div className="rounded-md border p-3 text-sm space-y-1">
          <p className="font-semibold">Verified freight balance handover</p>
          <p>
            {preview.freightHandover.tradeIds.length} linked POs · original gross freight{" "}
            {fmtSigned(Number(preview.freightHandover.originalFreightTotal))}
          </p>
          <p>Actual balance to transfer: {fmtSigned(Number(preview.freightHandover.signedBalance))}</p>
          <p>
            {preview.freightHandover.historyEntryCount} original statement entries remain in the original company. A new
            Properties creditor carries the outstanding balance; no old vouchers are moved or duplicated.
          </p>
        </div>
      )}
      <div className="space-y-2">
        {preview.accounts.map((item) => (
          <AccountPreviewRow key={item.account.id} item={item} />
        ))}
      </div>
      <Button className="w-full" variant="destructive" onClick={() => setConfirmOpen(true)}>
        {preview.freightHandover ? "Transfer verified freight balance" : "Execute migration"}
      </Button>
    </CardContent>
  );
}
