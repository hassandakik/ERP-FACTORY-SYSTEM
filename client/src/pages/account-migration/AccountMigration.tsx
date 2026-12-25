import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/PageHeader";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { ArrowRight, CheckCircle, Undo2 } from "lucide-react";
import { CompanyBadge } from "./AccountMultiSelect";
import { useAccountMigrationState } from "./useAccountMigrationState";
import { AccountMigrationCard } from "./AccountMigrationCard";
import { StatementHandoverCard } from "../StatementHandoverCard";
import { LegacyFreightAdjustmentCard } from "../LegacyFreightAdjustmentCard";
import { voidAsync } from "@/lib/voidAsync";
import { MigrationPreviewDetails } from "./MigrationPreviewDetails";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountMigrationCatalog } from "@/i18n/catalog/account-migration";

export default function AccountMigration() {
  const { t, tNode } = useModuleTranslation(accountMigrationCatalog);
  const {
    freightHandoverMode,
    setFreightHandoverMode,
    canPreview,
    companies,
    companiesError,
    confirmOpen,
    destCompany,
    destCompanyId,
    executeMutation,
    loadingCompanies,
    loadingPending,
    loadingSrcAccounts,
    pendingError,
    pendingMigrations,
    preview,
    previewMutation,
    refetchCompanies,
    refetchPendingMigrations,
    refetchSrcAccounts,
    selectedAccountIds,
    setConfirmOpen,
    setDestCompanyId,
    setPreview,
    setSelectedAccountIds,
    setSrcCompanyId,
    setUndoTarget,
    srcAccounts,
    srcAccountsError,
    srcAccountsQueryError,
    srcCompany,
    srcCompanyId,
    undoMutation,
    undoTarget,
  } = useAccountMigrationState();

  const renderCardDescription = () =>
    (loadingPending || pendingError || pendingMigrations.length > 0) && (
      <Card>
        <ActiveMigrationsMoveCardHeader />
        <CardContent className="space-y-3">
          {loadingPending ? (
            <Skeleton className="h-12 w-full" />
          ) : pendingError ? (
            <Button variant="outline" onClick={voidAsync(() => refetchPendingMigrations())}>
              {t("account-migration.retryLoading")}
            </Button>
          ) : (
            pendingMigrations.map((migration) => {
              const source = companies.find((c) => c.id === migration.srcCompanyId);
              const destination = companies.find((c) => c.id === migration.destCompanyId);
              return (
                <div
                  key={migration.migrationId}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3"
                >
                  <MigrationRoute {...{ migration, source, destination }} />
                  <Button variant="outline" onClick={() => setUndoTarget(migration)}>
                    <Undo2 className="me-2 h-4 w-4" />{" "}
                    {tNode("account-migration.moveBack", {
                      name: source?.name ?? t("account-migration.originalCompany"),
                    })}
                  </Button>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
    );
  return (
    <div className="space-y-6">
      <PageHeader
        title={t("account-migration.accountMigration")}
        subtitle="Move one or more ledger accounts with their complete statement history to another company"
      />

      <AccountMigrationCard
        companies={companies}
        companiesError={companiesError}
        destCompanyId={destCompanyId}
        loadingCompanies={loadingCompanies}
        loadingSrcAccounts={loadingSrcAccounts}
        refetchCompanies={refetchCompanies}
        refetchSrcAccounts={refetchSrcAccounts}
        selectedAccountIds={selectedAccountIds}
        setPreview={setPreview}
        setSelectedAccountIds={setSelectedAccountIds}
        setSrcCompanyId={setSrcCompanyId}
        srcAccounts={srcAccounts}
        srcAccountsError={srcAccountsError}
        srcAccountsQueryError={srcAccountsQueryError}
        srcCompanyId={srcCompanyId}
      />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground">
              2
            </span>
            {t("account-migration.destinationCompany")}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {loadingCompanies ? (
            <Skeleton className="h-10 w-full" />
          ) : (
            <Select
              value={destCompanyId}
              onValueChange={(v) => {
                setDestCompanyId(v);
                setPreview(null);
              }}
            >
              <SelectTrigger
                aria-label={t("account-migration.destinationCompany")}
                data-testid="select-destination-company"
              >
                <SelectValue placeholder={t("account-migration.selectDestination")} />
              </SelectTrigger>
              <SelectContent>
                {companies.map((company) => (
                  <SelectItem
                    key={company.id}
                    value={String(company.id)}
                    disabled={String(company.id) === srcCompanyId}
                  >
                    <div className="flex items-center gap-2">
                      <span>{company.name}</span>
                      <CompanyBadge company={company} />
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </CardContent>
      </Card>

      <label className="flex items-start gap-2 rounded-md border p-3 text-sm">
        <input
          type="checkbox"
          checked={freightHandoverMode}
          disabled={previewMutation.isPending || executeMutation.isPending}
          onChange={(e) => {
            setFreightHandoverMode(e.target.checked);
            setPreview(null);
          }}
        />
        <span>
          <strong>{t("account-migration.historicalProperties")}</strong>
          <span className="block">{t("account-migration.carryActualClosing")}</span>
        </span>
      </label>
      <Button
        className="w-full"
        disabled={!canPreview || previewMutation.isPending || (freightHandoverMode && selectedAccountIds.length !== 1)}
        onClick={() => previewMutation.mutate()}
      >
        {previewMutation.isPending ? t("account-migration.preparingPreview") : t("account-migration.previewMigration")}
      </Button>

      {preview && (
        <Card>
          <CardHeader>
            <CardTitle>{t("account-migration.migrationPreview")}</CardTitle>
            <CardDescription>
              {srcCompany?.name} <ArrowRight className="inline h-3 w-3 rtl:-scale-x-100" /> {destCompany?.name}
            </CardDescription>
          </CardHeader>
          <MigrationPreviewDetails {...{ preview, setConfirmOpen }} />
        </Card>
      )}

      <StatementHandoverCard srcCompanyId={srcCompanyId} destCompanyId={destCompanyId} accounts={srcAccounts} />
      <LegacyFreightAdjustmentCard srcCompanyId={srcCompanyId} destCompanyId={destCompanyId} />
      {renderCardDescription()}

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("account-migration.confirmAccount")}</DialogTitle>
            <DialogDescription>
              {preview?.freightHandover ? (
                <span>{t("account-migration.transferVerified")}</span>
              ) : (
                <>
                  {tNode("account-migration.moveAccounts", {
                    count: selectedAccountIds.length,
                    name: srcCompany?.name,
                    name2: destCompany?.name,
                  })}
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>
              {t("account-migration.cancel")}
            </Button>
            <Button variant="destructive" disabled={executeMutation.isPending} onClick={() => executeMutation.mutate()}>
              {executeMutation.isPending ? t("account-migration.migrating") : t("account-migration.confirmMigration")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!undoTarget}
        onOpenChange={(open) => {
          if (!open) setUndoTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("account-migration.moveAccountsBack")}</DialogTitle>
            <DialogDescription>
              {tNode("account-migration.returnAccountS", { count: undoTarget?.accounts.length ?? 0 })}{" "}
              {companies.find((company) => company.id === undoTarget?.srcCompanyId)?.name ?? "the original company"}
              {t("account-migration.includingAnyNew")}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setUndoTarget(null)}>
              {t("account-migration.cancel")}
            </Button>
            <Button
              variant="destructive"
              disabled={undoMutation.isPending || !undoTarget}
              onClick={() => undoMutation.mutate()}
            >
              {undoMutation.isPending ? t("account-migration.movingBack") : t("account-migration.confirmMoveBack")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ActiveMigrationsMoveCardHeader() {
  const { t } = useModuleTranslation(accountMigrationCatalog);
  return (
    <CardHeader>
      <CardTitle className="flex items-center gap-2">
        <CheckCircle className="h-5 w-5" /> {t("account-migration.activeMigrationsMove")}
      </CardTitle>
      <CardDescription>{t("account-migration.returnAccountAfter")}</CardDescription>
    </CardHeader>
  );
}

type Migration = ReturnType<typeof useAccountMigrationState>["pendingMigrations"][number];
type MigrationCompany = ReturnType<typeof useAccountMigrationState>["companies"][number];

function MigrationRoute(props: { migration: Migration; source?: MigrationCompany; destination?: MigrationCompany }) {
  const { t } = useModuleTranslation(accountMigrationCatalog);
  const { migration, source, destination } = props;
  return (
    <div className="space-y-1">
      <p className="text-sm font-medium">
        {source?.name ?? t("account-migration.company", { srcCompanyId: String(migration.srcCompanyId) })}{" "}
        <ArrowRight className="inline h-3 w-3 rtl:-scale-x-100" />{" "}
        {destination?.name ?? t("account-migration.companyLabel", { destCompanyId: String(migration.destCompanyId) })}
      </p>
      <p className="text-xs text-muted-foreground">
        {(migration.accounts ?? []).map((account) => account.originalCode).join(", ")}
      </p>
    </div>
  );
}
