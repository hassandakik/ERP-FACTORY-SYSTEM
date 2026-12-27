import { saveErrorToast } from "@/lib/saveErrorToast";
import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import { useToast } from "@/hooks/use-toast";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { readJson } from "@/pages/pos/retailPosTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";
import { retailLedgerApi } from "@/lib/api/retailLedger";
import { InventoryLedgerAccess } from "./RetailInventoryLedger";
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
    queryFn: () => readJson(retailLedgerApi.cashReasons),
  });
  useEffect(() => {
    if (reasonsQuery.data) {
      setDraft(Object.fromEntries(reasonsQuery.data.reasons.map((reason) => [reason.reasonCode, targetValue(reason)])));
    }
  }, [reasonsQuery.data]);

  const saveReasons = useCashReasonSave(draft, recordChanges);

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("retail.retailLedgerPanel.cashMovementAccounts")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {(reasonsQuery.data?.reasons ?? []).map((reason) => (
            <div key={reason.reasonCode}>
              <Label className="text-xs">
                {reason.label ?? reason.reasonCode} ({t(`retail.direction.${reason.direction}`)})
              </Label>
              <UnifiedAccountPicker
                options={[
                  { value: "__none__", name: t("retail.noAccountMovementsRefused") },
                  ...ledgers.map((account) => ({ value: `ledger:${account.id}`, name: account.name })),
                  ...banks.map((account) => ({ value: `bank:${account.id}`, name: account.name })),
                ]}
                value={draft[reason.reasonCode] || "__none__"}
                disabled={!recordChanges.allowed}
                onChange={(v) =>
                  setDraft((current) => ({ ...current, [reason.reasonCode]: v === "__none__" ? "" : v }))
                }
                placeholder={t("retail.retailLedgerPanel.noAccountMovementsRefused")}
                ariaLabel={t("retail.account", { label: reason.label ?? reason.reasonCode })}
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
      return (await apiRequest("PUT", retailLedgerApi.cashReasons, { reasons })).json();
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["retail-cash-reasons"] });
      toast({ title: t("retail.retailLedgerPanel.cashMovementAccountsSaved") });
    },
    onError: saveErrorToast(toast, { title: t("retail.retailLedgerPanel.couldNotSaveCashMovementAccounts") }),
  });
}
