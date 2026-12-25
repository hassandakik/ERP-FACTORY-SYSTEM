// Extracted from ./AccountMigration.tsx
import { CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { fmtSigned } from "./AccountMultiSelect";
import { AccountPreviewRow } from "./AccountPreviewRow";
import { useAccountMigrationState } from "./useAccountMigrationState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountMigrationCatalog } from "@/i18n/catalog/account-migration";

export function MigrationPreviewDetails({
  preview,
  setConfirmOpen,
}: { preview: NonNullable<ReturnType<typeof useAccountMigrationState>["preview"]> } & Pick<
  ReturnType<typeof useAccountMigrationState>,
  "setConfirmOpen"
>) {
  const { t, tNode } = useModuleTranslation(accountMigrationCatalog);
  return (
    <CardContent className="space-y-4">
      <div className="grid gap-3 md:grid-cols-3">
        <div className="rounded-md border p-3">
          <p className="text-xs text-muted-foreground">{t("account-migration.accounts")}</p>
          <p className="text-xl font-semibold">{preview.accounts.length}</p>
        </div>
        <div className="rounded-md border p-3">
          <p className="text-xs text-muted-foreground">{t("account-migration.postedEntries")}</p>
          <p className="text-xl font-semibold">{preview.grandTotalEntries}</p>
          {preview.grandHistoryEntries !== preview.grandTotalEntries && (
            <p className="text-xs text-muted-foreground">
              {tNode("account-migration.historicalEntries", { grandHistoryEntries: preview.grandHistoryEntries })}
            </p>
          )}
        </div>
        <div className="rounded-md border p-3">
          <p className="text-xs text-muted-foreground">{t("account-migration.closingBalance")}</p>
          <p className="text-xl font-semibold font-mono">{fmtSigned(preview.grandClosing)}</p>
        </div>
      </div>
      {preview.freightHandover && (
        <div className="rounded-md border p-3 text-sm space-y-1">
          <p className="font-semibold">{t("account-migration.verifiedFreight")}</p>
          <p>
            {tNode("account-migration.linkedPosOriginal", {
              count: preview.freightHandover.tradeIds.length,
              fmtSigned: fmtSigned(Number(preview.freightHandover.originalFreightTotal)),
            })}
          </p>
          <p>
            {tNode("account-migration.actualBalance", {
              fmtSigned: fmtSigned(Number(preview.freightHandover.signedBalance)),
            })}
          </p>
          <p>
            {tNode("account-migration.originalStatement", {
              historyEntryCount: preview.freightHandover.historyEntryCount,
            })}
          </p>
        </div>
      )}
      <div className="space-y-2">
        {preview.accounts.map((item) => (
          <AccountPreviewRow key={item.account.id} item={item} />
        ))}
      </div>
      <Button className="w-full" variant="destructive" onClick={() => setConfirmOpen(true)}>
        {preview.freightHandover
          ? t("account-migration.transferVerifiedFreight")
          : t("account-migration.executeMigration")}
      </Button>
    </CardContent>
  );
}
