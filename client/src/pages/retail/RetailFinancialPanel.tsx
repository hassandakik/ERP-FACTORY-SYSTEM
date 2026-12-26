import { saveErrorToast } from "@/lib/saveErrorToast";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CheckCircle2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import { useToast } from "@/hooks/use-toast";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { readJson, type Location } from "@/pages/pos/retailPosTypes";
import { RetailLedgerPanel } from "./RetailLedgerPanel";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailText, retailCatalog } from "@/i18n/catalog/retail";
import { type ReconciliationRow, RetailReconciliationProblems } from "./RetailReconciliationProblems";

interface AccountOption {
  id: number;
  code: string;
  name: string;
  accountType?: string;
}

interface FinancialAccounts {
  ledgers: AccountOption[];
  banks: AccountOption[];
}

interface RetailAccountingSettings {
  id: number;
  companyId: number;
  locationId: number | null;
  cashLedgerAccountId: number;
  cardLedgerAccountId: number;
  bankLedgerAccountId: number;
  bankAccountId: number | null;
  mobileLedgerAccountId: number;
  otherLedgerAccountId: number;
  salesRevenueLedgerAccountId: number;
  inventoryAssetLedgerAccountId: number;
  cogsLedgerAccountId: number;
  discountsLedgerAccountId: number;
  taxPayableLedgerAccountId: number;
  storeCreditLedgerAccountId: number;
}

interface Reconciliation {
  rows: ReconciliationRow[];
  summary: {
    sales: number;
    paymentMismatches: number;
    missingAccounting: number;
  };
}

const accountLabels = (): Array<[keyof RetailAccountingSettings, string]> => [
  ["cashLedgerAccountId", retailText("retail.cash")],
  ["cardLedgerAccountId", retailText("retail.cardClearing")],
  ["bankLedgerAccountId", retailText("retail.bankClearing")],
  ["mobileLedgerAccountId", retailText("retail.mobilePaymentClearing")],
  ["otherLedgerAccountId", retailText("retail.otherPaymentClearing")],
  ["salesRevenueLedgerAccountId", retailText("retail.retailSalesRevenue")],
  ["inventoryAssetLedgerAccountId", retailText("retail.retailInventoryAsset")],
  ["cogsLedgerAccountId", retailText("retail.retailCogs")],
  ["discountsLedgerAccountId", retailText("retail.discounts")],
  ["taxPayableLedgerAccountId", retailText("retail.taxPayable")],
  ["storeCreditLedgerAccountId", retailText("retail.storeCreditLiability")],
];

function RetailFinancialReconciliationCard({
  summary,
  problems,
}: {
  summary: Reconciliation["summary"] | undefined;
  problems: ReconciliationRow[];
}) {
  const { t } = useModuleTranslation(retailCatalog);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t("retail.retailFinancialPanel.retailFinancialReconciliation")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {summary ? (
          <>
            <div className="grid grid-cols-3 [&>*]:min-w-0 [&>*]:wrap-anywhere gap-2 text-sm">
              <div className="rounded-md border p-2">
                <div className="text-xs text-muted-foreground">{t("retail.retailFinancialPanel.salesChecked")}</div>
                <strong>{summary.sales}</strong>
              </div>
              <div className="rounded-md border p-2">
                <div className="text-xs text-muted-foreground">
                  {t("retail.retailFinancialPanel.paymentMismatches")}
                </div>
                <strong className={summary.paymentMismatches ? "text-destructive" : ""}>
                  {summary.paymentMismatches}
                </strong>
              </div>
              <div className="rounded-md border p-2">
                <div className="text-xs text-muted-foreground">
                  {t("retail.retailFinancialPanel.missingAccounting")}
                </div>
                <strong className={summary.missingAccounting ? "text-destructive" : ""}>
                  {summary.missingAccounting}
                </strong>
              </div>
            </div>
            {!problems.length ? (
              <div className="flex items-center gap-2 rounded-md border border-success-soft-border bg-success-soft p-3 text-sm">
                <CheckCircle2 className="h-4 w-4" />{" "}
                {t("retail.retailFinancialPanel.retailSalesPaymentsAndAccountingAre")}
              </div>
            ) : (
              <RetailReconciliationProblems problems={problems} />
            )}
          </>
        ) : (
          <div className="text-sm text-muted-foreground">{t("retail.retailFinancialPanel.loadingReconciliation")}</div>
        )}
      </CardContent>
    </Card>
  );
}

export function RetailFinancialPanel({ companyKey }: { companyKey: number }) {
  const { t } = useModuleTranslation(retailCatalog);

  const { toast } = useToast();
  const recordChanges = useExistingRecordChangeAccess();
  const [locationId, setLocationId] = useState("");
  const [draft, setDraft] = useState<RetailAccountingSettings | null>(null);

  const { data: locations = [] } = useQuery<Location[]>({
    queryKey: ["retail-financial-locations", companyKey],
    queryFn: () => readJson(API.locations.list.path),
  });
  const { data: accounts } = useQuery<FinancialAccounts>({
    queryKey: ["retail-financial-accounts", companyKey],
    queryFn: () => readJson("/api/retail/financial/accounts"),
  });
  const settingsUrl = useMemo(
    () => `/api/retail/financial/settings${locationId ? `?locationId=${locationId}` : ""}`,
    [locationId]
  );
  const settingsQuery = useQuery<RetailAccountingSettings>({
    queryKey: ["retail-financial-settings", companyKey, locationId],
    queryFn: () => readJson(settingsUrl),
  });
  useEffect(() => {
    if (settingsQuery.data) setDraft(settingsQuery.data);
  }, [settingsQuery.data]);

  const reconciliationUrl = useMemo(
    () => `/api/retail/financial/reconciliation${locationId ? `?locationId=${locationId}` : ""}`,
    [locationId]
  );
  const reconciliationQuery = useQuery<Reconciliation>({
    queryKey: ["retail-financial-reconciliation", companyKey, locationId],
    queryFn: () => readJson(reconciliationUrl),
    staleTime: 15_000,
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      if (!draft) throw new Error(t("retail.retailAccountingSettingsAre"));
      const response = await apiRequest("PUT", "/api/retail/financial/settings", {
        ...draft,
        locationId: locationId ? Number(locationId) : null,
      });
      return response.json();
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["retail-financial-settings"] }),
        queryClient.invalidateQueries({ queryKey: ["retail-financial-reconciliation"] }),
      ]);
      toast({ title: t("retail.retailFinancialPanel.retailAccountingSettingsSaved") });
    },
    onError: saveErrorToast(toast, { title: t("retail.retailFinancialPanel.couldNotSaveRetailAccounting") }),
  });

  const summary = reconciliationQuery.data?.summary;
  const problems = (reconciliationQuery.data?.rows ?? []).filter((row) => row.paymentMismatch || row.accountingMissing);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("retail.retailFinancialPanel.retailAccountingMapping")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div>
              <Label>{t("retail.retailFinancialPanel.scope")}</Label>
              <Select value={locationId || "__all__"} onValueChange={(v) => setLocationId(v === "__all__" ? "" : v)}>
                <SelectTrigger className="mt-1 h-10 w-full text-sm" aria-label={t("retail.retailFinancialPanel.scope")}>
                  <SelectValue placeholder={t("retail.retailFinancialPanel.companyDefault")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">{t("retail.retailFinancialPanel.companyDefault")}</SelectItem>
                  {locations
                    .filter((location) => location.id > 0)
                    .map((location) => (
                      <SelectItem key={location.id} value={String(location.id)}>
                        {location.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            {draft && accounts ? (
              <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                {accountLabels().map(([key, label]) => (
                  <div key={key}>
                    <Label className="text-xs">{label}</Label>
                    <UnifiedAccountPicker
                      options={accounts.ledgers.map((account) => ({
                        value: String(account.id),
                        name: account.name,
                      }))}
                      value={String(draft[key] ?? "")}
                      disabled={!recordChanges.allowed}
                      onChange={(v) => setDraft((current) => (current ? { ...current, [key]: Number(v) } : current))}
                      ariaLabel={label}
                      placeholder={t("retail.retailFinancialPanel.selectAccount")}
                      className="mt-1 h-9"
                    />
                  </div>
                ))}
                <div>
                  <Label className="text-xs">{t("retail.retailFinancialPanel.bankAccountOptional")}</Label>
                  <UnifiedAccountPicker
                    options={[
                      { value: "__none__", name: t("retail.useBankClearingLedger") },
                      ...accounts.banks.map((account) => ({
                        value: String(account.id),
                        name: account.name,
                      })),
                    ]}
                    value={draft.bankAccountId != null ? String(draft.bankAccountId) : "__none__"}
                    disabled={!recordChanges.allowed}
                    onChange={(v) =>
                      setDraft((current) =>
                        current ? { ...current, bankAccountId: v !== "__none__" ? Number(v) : null } : current
                      )
                    }
                    ariaLabel={t("retail.bankAccountOptional")}
                    placeholder={t("retail.retailFinancialPanel.useBankClearingLedger")}
                    className="mt-1 h-9"
                  />
                </div>
              </div>
            ) : (
              <div className="text-sm text-muted-foreground">
                {t("retail.retailFinancialPanel.loadingAccountingMapping")}
              </div>
            )}
            {recordChanges.allowed && (
              <Button disabled={!draft || saveMutation.isPending} onClick={() => saveMutation.mutate()}>
                <Save className="me-2 h-4 w-4" /> {t("retail.retailFinancialPanel.saveMapping")}
              </Button>
            )}
          </CardContent>
        </Card>

        <RetailFinancialReconciliationCard summary={summary} problems={problems} />
      </div>
      {accounts ? (
        <RetailLedgerPanel companyKey={companyKey} ledgers={accounts.ledgers} banks={accounts.banks} />
      ) : null}
    </div>
  );
}
