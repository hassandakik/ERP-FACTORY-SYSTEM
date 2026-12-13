import { useDisplayUsdNumberFormatter } from "@/hooks/use-display-usd-formatter";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useEffect, useState } from "react";
import { DataTable } from "@/components/ui/data-table";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import { useCan } from "@/hooks/useCan";
import { useCompany, type Company } from "@/contexts/CompanyContext";
import { useToast } from "@/hooks/use-toast";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { readJson } from "@/pages/pos/retailPosTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";

interface AccountOption {
  id: number;
  code: string;
  name: string;
}

interface CashReason {
  reasonCode: string;
  label: string | null;
  direction: "cash_in" | "cash_out" | "either";
  ledgerAccountId: number | null;
  bankAccountId: number | null;
  source: "mapping" | "default" | "none";
}

interface OpeningPlan {
  openingDate: string;
  subLedgerValue: string;
  ledgerBalance: string;
  amount: string;
  stockRows: number;
  laterDocuments: number;
  alreadyApplied: { openingDate: string; voucherId: number | null } | null;
  blockers: string[];
  planHash: string;
}

interface InventoryReconciliation {
  applicable: boolean;
  opening: { openingDate: string; voucherId: number | null } | null;
  ledger: string;
  subLedger: string;
  difference: string;
  sackValuation?: {
    trackedExactValue: string;
    trackedBookedValue: string;
    projectionResidual: string;
    submittedSacks: number;
  };
  locationControl?: {
    locations: { locationId: number; name: string; ordinary: string; tracked: string; value: string }[];
    accounts: {
      accountId: number;
      name: string;
      locations: number[];
      expected: string;
      ledger: string;
      difference: string;
    }[];
    unmapped: string;
    reconciled: boolean;
  };
  pendingSackControl?: {
    pendingSacks: number;
    invalidReceipts: number;
    expected: string;
    ledger: string;
    difference: string;
    reconciled: boolean;
  };
}

const DATE_INPUT = { type: "date", "aria-label": "Opening Date" } as const;

const targetValue = (reason: { ledgerAccountId: number | null; bankAccountId: number | null }) =>
  reason.bankAccountId
    ? `bank:${reason.bankAccountId}`
    : reason.ledgerAccountId
      ? `ledger:${reason.ledgerAccountId}`
      : "";

/**
 * Wave 17 (D): the account each cash movement reason posts to, the Retail
 * inventory opening (Owner preview/apply) and RETAIL-INVENTORY against the
 * Retail stock sub-ledger.
 */
export function RetailLedgerPanel({
  companyKey,
  ledgers,
  banks,
}: {
  companyKey: number;
  ledgers: AccountOption[];
  banks: AccountOption[];
}) {
  const { t } = useModuleTranslation(retailCatalog);

  const recordChanges = useExistingRecordChangeAccess();
  const [draft, setDraft] = useState<Record<string, string>>({});
  const reasonsQuery = useQuery<{ reasons: CashReason[] }>({
    queryKey: ["retail-cash-reasons", companyKey],
    queryFn: () => readJson("/api/retail/financial/cash-reasons"),
  });
  useEffect(() => {
    if (reasonsQuery.data) {
      setDraft(Object.fromEntries(reasonsQuery.data.reasons.map((reason) => [reason.reasonCode, targetValue(reason)])));
    }
  }, [reasonsQuery.data]);

  const saveReasons = useCashReasonSave(draft, recordChanges);

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("retail.retailLedgerPanel.cashMovementAccounts")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {(reasonsQuery.data?.reasons ?? []).map((reason) => (
            <div key={reason.reasonCode}>
              <Label className="text-xs">
                {reason.label ?? reason.reasonCode} ({reason.direction.replace("_", " ")})
              </Label>
              <UnifiedAccountPicker
                options={[
                  { value: "__none__", name: "No account (movements refused)" },
                  ...ledgers.map((account) => ({ value: `ledger:${account.id}`, name: account.name })),
                  ...banks.map((account) => ({ value: `bank:${account.id}`, name: account.name })),
                ]}
                value={draft[reason.reasonCode] || "__none__"}
                disabled={!recordChanges.allowed}
                onChange={(v) =>
                  setDraft((current) => ({ ...current, [reason.reasonCode]: v === "__none__" ? "" : v }))
                }
                placeholder={t("retail.retailLedgerPanel.noAccountMovementsRefused")}
                ariaLabel={`${reason.label ?? reason.reasonCode} account`}
                className="mt-1 h-9"
              />
            </div>
          ))}
          {recordChanges.allowed && (
            <Button disabled={saveReasons.isPending || !reasonsQuery.data} onClick={() => saveReasons.mutate()}>
              <Save className="me-2 h-4 w-4" /> {t("retail.retailLedgerPanel.saveCashMovementAccounts")}
            </Button>
          )}
        </CardContent>
      </Card>

      <InventoryLedgerAccess companyKey={companyKey} />
    </div>
  );
}

function useCashReasonSave(
  draft: Record<string, string>,
  recordChanges: ReturnType<typeof useExistingRecordChangeAccess>
) {
  const { t } = useModuleTranslation(retailCatalog);

  const { toast } = useToast();
  return useMutation({
    mutationFn: async () => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const reasons = Object.entries(draft).map(([reasonCode, value]) => {
        const [kind, id] = value.split(":");
        return {
          reasonCode,
          ledgerAccountId: kind === "ledger" ? Number(id) : null,
          bankAccountId: kind === "bank" ? Number(id) : null,
        };
      });
      return (await apiRequest("PUT", "/api/retail/financial/cash-reasons", { reasons })).json();
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["retail-cash-reasons"] });
      toast({ title: t("retail.retailLedgerPanel.cashMovementAccountsSaved") });
    },
    onError: (error: Error) =>
      toast({
        title: t("retail.retailLedgerPanel.couldNotSaveCashMovementAccounts"),
        description: error.message,
        variant: "destructive",
      }),
  });
}

function InventoryLedgerAccess({ companyKey }: { companyKey: number }) {
  const { selectedCompany, isCheckingCompanySession } = useCompany();
  const role = selectedCompany?.role;
  const unrestricted =
    !isCheckingCompanySession &&
    isRetailCompanyMember(selectedCompany, companyKey) &&
    !!role &&
    !hasRolePermission(role, "pos.terminal");
  const accounting = useCan("erp.vouchers", "view", { featureKey: "mod_accounting", legacyAllowed: unrestricted });
  const cost = useCan("retail.stock_items", "view", { featureKey: "fld_cost_price", legacyAllowed: unrestricted });
  const owner = hasRolePermission(role, "company.owner_or_developer");
  const vouchers = useCan("erp.vouchers", "create", {
    featureKey: "act_create_voucher",
    legacyAllowed: unrestricted && owner,
  });
  const recordChanges = useExistingRecordChangeAccess();
  if (!unrestricted || !accounting.allowed || !cost.allowed) return null;
  const canApply = vouchers.allowed && recordChanges.allowed;
  return (
    <InventoryLedgerCard
      key={companyKey + "-" + role + "-" + canApply}
      companyKey={companyKey}
      role={role}
      canPreview={owner}
      canApply={canApply}
    />
  );
}

function InventoryLedgerCard({
  companyKey,
  role,
  canPreview,
  canApply,
}: {
  companyKey: number;
  role: string;
  canPreview: boolean;
  canApply: boolean;
}) {
  const { t, tNode } = useModuleTranslation(retailCatalog);

  const { toast } = useToast();
  const [openingDate, setOpeningDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [plan, setPlan] = useState<OpeningPlan | null>(null);

  const reconciliationQuery = useQuery<InventoryReconciliation>({
    queryKey: ["retail-inventory-reconciliation", companyKey, role],
    queryFn: () => readJson("/api/retail/financial/inventory-reconciliation"),
    staleTime: 15_000,
  });

  const preview = useMutation({
    mutationFn: async () =>
      readJson<OpeningPlan>(
        `/api/retail/financial/inventory-opening/preview?openingDate=${encodeURIComponent(openingDate)}`
      ),
    onSuccess: (result) => setPlan(result),
    onError: (error: Error) =>
      toast({
        title: t("retail.retailLedgerPanel.couldNotPreviewTheOpening"),
        description: error.message,
        variant: "destructive",
      }),
  });

  const apply = useMutation({
    mutationFn: async () => {
      if (!canApply) throw new Error("Opening voucher permission is required.");
      if (!plan) throw new Error("Preview the opening first");
      return (
        await apiRequest("POST", "/api/retail/financial/inventory-opening/apply", {
          openingDate: plan.openingDate,
          planHash: plan.planHash,
          confirm: true,
        })
      ).json();
    },
    onSuccess: async () => {
      setPlan(null);
      await queryClient.invalidateQueries({ queryKey: ["retail-inventory-reconciliation"] });
      toast({ title: t("retail.retailLedgerPanel.retailInventoryOpeningApplied") });
    },
    onError: (error: Error) =>
      toast({
        title: t("retail.retailLedgerPanel.couldNotApplyTheOpening"),
        description: error.message,
        variant: "destructive",
      }),
  });

  const reconciliation = reconciliationQuery.data;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t("retail.retailLedgerPanel.retailInventoryInTheLedger")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <InventoryBalanceSummary reconciliation={reconciliation} />
        <TrackedSackValuation control={reconciliation?.sackValuation} />
        <PendingSackLedger control={reconciliation?.pendingSackControl} />
        <LocationLedger control={reconciliation?.locationControl} />
        {reconciliation?.opening ? (
          <div>
            {tNode("retail.retailLedgerPanel.openingAppliedOn", { openingDate: reconciliation.opening.openingDate })}
          </div>
        ) : canPreview && reconciliation ? (
          <>
            <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
              <Input {...DATE_INPUT} value={openingDate} onChange={(event) => setOpeningDate(event.target.value)} />
              <Button variant="outline" disabled={preview.isPending} onClick={() => preview.mutate()}>
                {t("retail.retailLedgerPanel.previewOpening")}
              </Button>
              {canApply && (
                <Button disabled={!plan || plan.blockers.length > 0 || apply.isPending} onClick={() => apply.mutate()}>
                  {t("retail.retailLedgerPanel.applyOpening")}
                </Button>
              )}
            </div>
            {plan ? (
              <div className="rounded-md border p-2 text-xs">
                {tNode("retail.retailLedgerPanel.stockRowsLedgerOpeningJournal", {
                  subLedgerValue: plan.subLedgerValue,
                  stockRows: plan.stockRows,
                  ledgerBalance: plan.ledgerBalance,
                  amount: plan.amount,
                })}
                {plan.blockers.length ? <div className="text-destructive">{plan.blockers.join(", ")}</div> : null}
              </div>
            ) : null}
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}

function isRetailCompanyMember(company: Company | null | undefined, companyKey: number) {
  return company?.id === companyKey && company.companyType === "retail" && company.assignedLocationId == null;
}

function InventoryBalanceSummary({ reconciliation }: { reconciliation: InventoryReconciliation | undefined }) {
  const formatDisplayUsd = useDisplayUsdNumberFormatter(false);
  const { t } = useModuleTranslation(retailCatalog);

  return reconciliation ? (
    <div className="grid grid-cols-3 [&>*]:min-w-0 [&>*]:wrap-anywhere gap-2">
      <div className="rounded-md border p-2">
        <div className="text-xs text-muted-foreground">{t("retail.retailLedgerPanel.ledger")}</div>
        <strong>{formatDisplayUsd(reconciliation.ledger, 2)}</strong>
      </div>
      <div className="rounded-md border p-2">
        <div className="text-xs text-muted-foreground">{t("retail.retailLedgerPanel.stockSubLedger")}</div>
        <strong>{formatDisplayUsd(reconciliation.subLedger, 2)}</strong>
      </div>
      <div className="rounded-md border p-2">
        <div className="text-xs text-muted-foreground">{t("retail.retailLedgerPanel.difference")}</div>
        <strong className={reconciliation.difference !== "0.00" ? "text-destructive" : ""}>
          {formatDisplayUsd(reconciliation.difference, 2)}
        </strong>
      </div>
    </div>
  ) : null;
}

function TrackedSackValuation({ control }: { control: InventoryReconciliation["sackValuation"] }) {
  const { t, tNode } = useModuleTranslation(retailCatalog);

  if (!control) return null;
  return (
    <div className="rounded-md border p-3 space-y-1">
      <strong>{t("retail.retailLedgerPanel.trackedSackInventory")}</strong>
      <div>
        {tNode("retail.retailLedgerPanel.originalExactRemainingCostUsd", {
          Number: Number(control.trackedExactValue).toFixed(6),
        })}
      </div>
      <div>
        {tNode("retail.retailLedgerPanel.bookedRemainingCostUsedInNet", {
          trackedBookedValue: control.trackedBookedValue,
        })}
      </div>
      <div className="text-xs text-muted-foreground">
        {tNode("retail.retailLedgerPanel.submittedSacksOrdinaryInventoryRemainsSeparately", {
          submittedSacks: control.submittedSacks,
        })}
      </div>
    </div>
  );
}

function PendingSackLedger({ control }: { control: InventoryReconciliation["pendingSackControl"] }) {
  const { t, tNode } = useModuleTranslation(retailCatalog);

  if (!control) return null;
  return (
    <div className="rounded-md border p-3 space-y-1">
      <strong>{t("retail.retailLedgerPanel.pendingSackReconciliation")}</strong>
      <div>
        {tNode("retail.retailLedgerPanel.openPendingReceiptsExpectedUsd", {
          pendingSacks: control.pendingSacks,
          expected: control.expected,
        })}
      </div>
      <div>
        {tNode("retail.retailLedgerPanel.ledgerUsdDifference", { ledger: control.ledger })}{" "}
        <span className={control.reconciled ? "" : "text-destructive"}>{control.difference}</span>
      </div>
      {!control.reconciled && (
        <div className="text-destructive">
          {tNode("retail.retailLedgerPanel.reviewRequiredReceiptsWithMissingOr", {
            invalidReceipts: control.invalidReceipts,
          })}
        </div>
      )}
    </div>
  );
}

function LocationLedger({ control }: { control: InventoryReconciliation["locationControl"] }) {
  const formatDisplayUsd = useDisplayUsdNumberFormatter(false);
  const { t, tNode } = useModuleTranslation(retailCatalog);

  if (!control) return null;
  return (
    <details className="rounded-md border p-3">
      <summary className="cursor-pointer font-medium">
        {t("retail.retailLedgerPanel.inventoryByLocationAndLedgerAccount")}
      </summary>
      <div className="mt-2">
        <DataTable
          className="text-xs"
          columns={[
            { id: "name", header: "Location", value: (l) => l.name },
            {
              id: "ordinary",
              header: "Ordinary stock",
              value: (l) => l.ordinary,
              format: (value) => formatDisplayUsd(value as string, 2),
            },
            {
              id: "tracked",
              header: "Sack stock",
              value: (l) => l.tracked,
              format: (value) => formatDisplayUsd(value as string, 2),
            },
            {
              id: "value",
              header: "Total value",
              value: (l) => l.value,
              format: (value) => formatDisplayUsd(value as string, 2),
            },
          ]}
          rows={control.locations}
          rowKey={(l) => l.locationId}
        />
      </div>
      <p className="my-2 text-xs">{t("retail.retailLedgerPanel.forALedgerAccountSharedBy")}</p>
      {control.accounts.map((a) => (
        <p key={a.accountId} className="text-xs">
          {tNode("retail.retailLedgerPanel.stockLedgerDifference", {
            name: a.name,
            expected: a.expected,
            ledger: a.ledger,
          })}{" "}
          <strong>{a.difference}</strong>
        </p>
      ))}
      {control.unmapped !== "0.00" && (
        <p role="alert">
          {tNode("retail.retailLedgerPanel.stockWithoutAMappedAccountUsd", { unmapped: control.unmapped })}
        </p>
      )}
    </details>
  );
}
