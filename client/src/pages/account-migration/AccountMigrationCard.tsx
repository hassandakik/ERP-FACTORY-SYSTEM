// Extracted from ./AccountMigration.tsx
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { AccountMultiSelect, CompanyBadge } from "./AccountMultiSelect";
import { useAccountMigrationState } from "./useAccountMigrationState";
import { voidAsync } from "@/lib/voidAsync";
import type { ReactNode } from "react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountMigrationCatalog } from "@/i18n/catalog/account-migration";

function LoadFailure({
  title,
  onRetry,
  children,
}: {
  title: string;
  onRetry: () => Promise<unknown>;
  children?: ReactNode;
}) {
  const { t } = useModuleTranslation(accountMigrationCatalog);
  return (
    <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">
      <p className="font-medium text-destructive">{title}</p>
      {children}
      <Button type="button" variant="outline" size="sm" className="mt-2" onClick={voidAsync(onRetry)}>
        {t("account-migration.retry")}
      </Button>
    </div>
  );
}

export function AccountMigrationCard({
  companies,
  companiesError,
  destCompanyId,
  loadingCompanies,
  loadingSrcAccounts,
  refetchCompanies,
  refetchSrcAccounts,
  selectedAccountIds,
  setPreview,
  setSelectedAccountIds,
  setSrcCompanyId,
  srcAccounts,
  srcAccountsError,
  srcAccountsQueryError,
  srcCompanyId,
}: Pick<
  ReturnType<typeof useAccountMigrationState>,
  | "companies"
  | "companiesError"
  | "destCompanyId"
  | "loadingCompanies"
  | "loadingSrcAccounts"
  | "refetchCompanies"
  | "refetchSrcAccounts"
  | "selectedAccountIds"
  | "setPreview"
  | "setSelectedAccountIds"
  | "setSrcCompanyId"
  | "srcAccounts"
  | "srcAccountsError"
  | "srcAccountsQueryError"
  | "srcCompanyId"
>) {
  const { t } = useModuleTranslation(accountMigrationCatalog);
  return (
    <Card>
      <CardHeader>
        <SourcePickCompanySection />
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <label className="text-sm font-medium">{t("account-migration.sourceCompany")}</label>
          {loadingCompanies ? (
            <Skeleton className="h-10 w-full" />
          ) : companiesError ? (
            <LoadFailure title={t("account-migration.companiesCouldNot")} onRetry={() => refetchCompanies()} />
          ) : (
            <Select
              value={srcCompanyId}
              onValueChange={(v) => {
                setSrcCompanyId(v);
                setSelectedAccountIds([]);
                setPreview(null);
              }}
            >
              <SelectTrigger aria-label={t("account-migration.sourceCompany")} data-testid="select-source-company">
                <SelectValue placeholder={t("account-migration.selectCompany")} />
              </SelectTrigger>
              <SelectContent>
                {companies.map((company) => (
                  <SelectItem
                    key={company.id}
                    value={String(company.id)}
                    disabled={String(company.id) === destCompanyId}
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
        </div>

        {srcCompanyId && (
          <div className="space-y-2">
            <label className="text-sm font-medium">{t("account-migration.accounts")}</label>
            {loadingSrcAccounts ? (
              <Skeleton className="h-10 w-full" />
            ) : srcAccountsError ? (
              <LoadFailure title={t("account-migration.accountsCouldNot")} onRetry={() => refetchSrcAccounts()}>
                <p className="mt-1 text-xs text-muted-foreground">
                  {srcAccountsQueryError instanceof Error
                    ? srcAccountsQueryError.message
                    : t("account-migration.sourceCompanyAccounts")}
                </p>
              </LoadFailure>
            ) : (
              <AccountMultiSelect
                accounts={srcAccounts}
                selectedIds={selectedAccountIds}
                onChange={(ids) => {
                  setSelectedAccountIds(ids);
                  setPreview(null);
                }}
              />
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function SourcePickCompanySection() {
  const { t } = useModuleTranslation(accountMigrationCatalog);
  return (
    <CardTitle className="flex items-center gap-2">
      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground">
        1
      </span>
      {t("account-migration.sourcePickCompany")}
    </CardTitle>
  );
}
