import { useDisplayUsdNumberFormatter } from "@/hooks/use-display-usd-formatter";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Save } from "lucide-react";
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
import { retailCatalog } from "@/i18n/catalog/retail";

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

interface ReconciliationRow {
  sale_id: number;
  status: string;
  totalAmount: number;
  payments: number;
  refunds: number;
  accounting_voucher_id: number | null;
  paymentMismatch: boolean;
  accountingMissing: boolean;
  created_at: string;
}

interface Reconciliation {
  rows: ReconciliationRow[];
  summary: {
    sales: number;
    paymentMismatches: number;
    missingAccounting: number;
  };
}

const LABELS: Array<[keyof RetailAccountingSettings, string]> = [
  ["cashLedgerAccountId", "Cash"],
  ["cardLedgerAccountId", "Card clearing"],
  ["bankLedgerAccountId", "Bank clearing"],
  ["mobileLedgerAccountId", "Mobile payment clearing"],
  ["otherLedgerAccountId", "Other payment clearing"],
  ["salesRevenueLedgerAccountId", "Retail sales revenue"],
  ["inventoryAssetLedgerAccountId", "Retail inventory asset"],
  ["cogsLedgerAccountId", "Retail COGS"],
  ["discountsLedgerAccountId", "Discounts"],
  ["taxPayableLedgerAccountId", "Tax payable"],
  ["storeCreditLedgerAccountId", "Store credit liability"],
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
      if (!draft) throw new Error("Retail accounting settings are not loaded");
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
    onError: (error: Error) =>
      toast({
        title: t("retail.retailFinancialPanel.couldNotSaveRetailAccounting"),
        description: error.message,
        variant: "destructive",
      }),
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
              <div className="grid gap-2 md:grid-cols-2">
                {LABELS.map(([key, label]) => (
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
                      { value: "__none__", name: "Use bank clearing ledger" },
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
                    ariaLabel="Bank account (optional)"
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

function RetailReconciliationProblems({ problems }: { problems: ReconciliationRow[] }) {
  const formatDisplayUsd = useDisplayUsdNumberFormatter(false);
  const { tNode } = useModuleTranslation(retailCatalog);
  return (
    <div className="max-h-64 space-y-2 overflow-y-auto">
      {problems.slice(0, 50).map((row) => (
        <div key={row.sale_id} className="rounded-md border border-destructive/30 p-2 text-sm">
          <div className="flex items-center justify-between gap-2">
            <strong className="flex items-center gap-1">
              <AlertTriangle className="h-4 w-4 text-destructive" />{" "}
              {tNode("retail.retailFinancialPanel.sale", { sale_id: row.sale_id })}
            </strong>
            <span>{new Date(row.created_at).toLocaleString()}</span>
          </div>
          <div className="mt-1 text-xs text-muted-foreground">
            {tNode("retail.retailFinancialPanel.salePaidRefunds", {
              totalAmount: formatDisplayUsd(row.totalAmount, 2),
              payments: formatDisplayUsd(row.payments, 2),
              refunds: formatDisplayUsd(row.refunds, 2),
            })}
            {row.accountingMissing ? " · accounting missing" : ""}
            {row.paymentMismatch ? " · payment mismatch" : ""}
          </div>
        </div>
      ))}
    </div>
  );
}
