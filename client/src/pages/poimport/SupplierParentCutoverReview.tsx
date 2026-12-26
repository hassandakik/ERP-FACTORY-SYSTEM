import { ErrorText } from "@/components/error-help/ErrorText";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { API } from "./PropertiesIntercompanyPOImportTypes";
import { PropertiesCutoverAuditPanel } from "./PropertiesCutoverAuditPanel";
import { apiRequest } from "@/lib/queryClient";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { poimportCatalog, poimportText } from "@/i18n/catalog/poimport";

type CutoverReview = {
  propertiesCompanyId: number;
  erpCompanyId: number;
  asOf: string;
  properties: { name: string; parentCompanyId: number | null };
  erp: { name: string; parentCompanyId: number | null };
  globalParentId: number | null;
  authorizedErpChildren: Array<{ id: number; name: string }>;
  rows: Array<{
    id: number;
    code: string;
    name: string;
    active: boolean;
    deleted: boolean;
    opening: string | null;
    debit: string | null;
    credit: string | null;
    balance: string | null;
    sharedSupplierBalanceInProperties: string | null;
    matches: Array<{ id: number; code: string; name: string; existingBalance: string | null }>;
  }>;
  parentAccounts: Array<{ accountId: number; accountName: string; balance: string; counterpartyCompanyIds: number[] }>;
  warnings: string[];
};

function signed(value: string | null) {
  if (value === null) return "—";
  if (/^-?0(?:\.0+)?$/.test(value)) return "0.00";
  return value.startsWith("-") ? `${value.slice(1)} Cr` : `${value} Dr`;
}

/** Intercompany credit accounts already open for the parent. */
function ParentCreditAccounts({ accounts }: { accounts: CutoverReview["parentAccounts"] }) {
  const { t } = useModuleTranslation(poimportCatalog);
  return (
    <DataTable
      columns={[
        { id: "account", header: t("poimport.account"), cell: (account) => account.accountName },
        { id: "balance", header: t("poimport.balance"), cell: (account) => signed(account.balance) },
        {
          id: "visibleCounterpartIds",
          header: t("poimport.visibleCounterpartIds"),
          cell: (account) => account.counterpartyCompanyIds.join(", ") || t("poimport.unresolved"),
        },
      ]}
      rows={accounts}
      rowKey={(account) => account.accountId}
    />
  );
}

export function SupplierParentCutoverReview({ companyId, erpCompanyId }: { companyId: number; erpCompanyId: number }) {
  const { t, tNode } = useModuleTranslation(poimportCatalog);
  const [open, setOpen] = useState(false);
  const query = useQuery<CutoverReview>({
    queryKey: companyQueryKey(`${API}/supplier-parent-review`, companyId, erpCompanyId),
    enabled: open && companyId > 0 && erpCompanyId > 0,
    queryFn: async () => {
      const response = await apiRequest("GET", `${API}/supplier-parent-review?erpCompanyId=${erpCompanyId}`).catch(
        () => {
          throw new Error(poimportText("poimport.unableToLoadSupplier"));
        }
      );
      const data = (await response.json()) as CutoverReview;
      if (data.propertiesCompanyId !== companyId || data.erpCompanyId !== erpCompanyId) {
        throw new Error(poimportText("poimport.companyChangedRefreshThe"));
      }
      return data;
    },
    retry: false,
  });
  return (
    <>
      <Card data-testid="supplier-parent-cutover-review">
        <CardHeader>
          <CardTitle>{t("poimport.supplierStatementsAndParent")}</CardTitle>
          <CardDescription>{t("poimport.readOnlyBalanceSnapshot")}</CardDescription>
          <Button type="button" variant="outline" onClick={() => setOpen((value) => !value)}>
            {open ? t("poimport.closeSupplierReview") : t("poimport.reviewSuppliersAndParent")}
          </Button>
        </CardHeader>
        {open && (
          <CardContent className="space-y-4">
            {query.isPending && <p>{t("poimport.loadingSupplierBalances")}</p>}
            {query.isError && (
              <ErrorText role="alert" className="text-destructive">
                {query.error.message}
              </ErrorText>
            )}
            {query.data && (
              <>
                <p className="text-sm text-muted-foreground">
                  {tNode("poimport.asOfHistoricalUsd", {
                    name: query.data.erp.name,
                    name2: query.data.properties.name,
                    asOf: query.data.asOf,
                  })}
                </p>
                <p className="text-sm">
                  {tNode("poimport.currentErpParentCurrent", {
                    parentCompanyId: query.data.erp.parentCompanyId ?? t("poimport.none2"),
                    parentCompanyId2: query.data.properties.parentCompanyId ?? t("poimport.none2"),
                    globalParentId: query.data.globalParentId ?? t("poimport.notAvailable"),
                  })}
                </p>
                <p className="text-sm">
                  {t("poimport.authorizedErpChildren")}{" "}
                  {query.data.authorizedErpChildren.map((child) => child.name).join(", ") || t("poimport.none2")}
                </p>
                <div className="overflow-x-auto">
                  <DataTable
                    columns={[
                      {
                        id: "supplier",
                        header: t("poimport.supplierHeading"),
                        cell: (row) => (
                          <>
                            {row.code} — {row.name}
                            {row.deleted
                              ? ` ${t("poimport.deletedHistory")}`
                              : row.active
                                ? ""
                                : ` ${t("poimport.inactive2")}`}
                          </>
                        ),
                      },
                      { id: "opening", header: t("poimport.openingHeading"), cell: (row) => signed(row.opening) },
                      { id: "debit", header: t("poimport.debits"), value: (row) => row.debit },
                      { id: "credit", header: t("poimport.credits"), value: (row) => row.credit },
                      { id: "closing", header: t("poimport.closingHeading"), cell: (row) => signed(row.balance) },
                      {
                        id: "shared",
                        header: t("poimport.alreadyPostedInProperties"),
                        cell: (row) => signed(row.sharedSupplierBalanceInProperties),
                      },
                      {
                        id: "matches",
                        header: t("poimport.possibleMatches"),
                        cell: (row) =>
                          row.matches
                            .map((match) => `${match.code} — ${match.name}: ${signed(match.existingBalance)}`)
                            .join("; ") || t("poimport.noCandidate"),
                      },
                    ]}
                    rows={query.data.rows}
                    rowKey={(row) => row.id}
                  />
                </div>
                <p className="font-medium">{t("poimport.existingIntercompanyCreditAcco")}</p>
                <div className="overflow-x-auto">
                  <ParentCreditAccounts accounts={query.data.parentAccounts} />
                </div>
                {query.data.warnings.map((warning) => (
                  <p key={warning} className="text-sm text-muted-foreground">
                    {warning}
                  </p>
                ))}
                <Button
                  type="button"
                  variant="outline"
                  disabled={query.isFetching}
                  onClick={() => void query.refetch()}
                >
                  {t("poimport.refreshBalances")}
                </Button>
              </>
            )}
          </CardContent>
        )}
      </Card>
      <PropertiesCutoverAuditPanel
        key={`${companyId}:${erpCompanyId}`}
        companyId={companyId}
        erpCompanyId={erpCompanyId}
      />
    </>
  );
}
