// Extracted from ./FactorySupplierStatement.tsx to keep that module under the source-size cap.
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import type { CurrencyGroup } from "../factory-suppliers/factorySupplierTypes";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ApiListRow, AuthMe } from "@shared/apiTypes";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { factoryApiRequest } from "@/lib/factoryApi";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySuppliersCatalog } from "@/i18n/catalog/factory-suppliers";

// ─── Row-total helpers ───────────────────────────────────────────────────────

/**
 * Canonical row total for the GOODS SUPPLIER perspective
 * (how much this supplier should receive for this container).
 *
 * Priority:
 *  1. `finalPayableAmount` (set at offload) — this is the ALL-IN company cost
 *     (base + freight + OC + commission + duty).  We display it as-is and note
 *     that commission is "incl. in total" so the user knows the breakdown.
 *  2. Pre-offload fallback: `value` only (kg × rate + same-currency freight).
 *     Commission is a SEPARATE obligation to the broker — it is not owed to this
 *     goods supplier, so we do NOT add it to the row total.
 *
 * The group "Net Owed to Supplier" footer uses the backend's netPayable field
 * (totalValue − effectiveCommission − paid) which correctly excludes the
 * commission from what this supplier receives.
 */
/** A row inside the supplier statement — base entry plus the extra fields the
 * broker-container view and commission display read. */
export interface StatementRow {
  id: number;
  name?: string;
  containerNumber?: string | null;
  status?: string;
  date?: string;
  arrivalDate?: string | null;
  origin?: string | null;
  supplierName?: string;
  value: string;
  totalKg?: string | null;
  ratePerKg?: string | null;
  actualReceivedKg?: string | null;
  finalPayableAmount?: string | null;
  commissionAmount?: string | null;
  commissionCurrencyCode?: string | null;
  totalCommission?: string;
}

export function getRowTotalOwed(c: StatementRow): number {
  const fp = parseFloat(c.finalPayableAmount ?? "");
  if (!isNaN(fp) && fp > 0) return fp;
  // Pre-offload: goods value only (no commission — that goes to the broker)
  return parseFloat(c.value || "0");
}

/** True when the row is using the backend canonical total (post-offload). */
export function rowUsesCanonical(c: StatementRow): boolean {
  const fp = parseFloat(c.finalPayableAmount ?? "");
  return !isNaN(fp) && fp > 0;
}

/**
 * Commission to display for a row.
 * Post-offload: use totalCommission (canonical factoryContainerCommissions sum).
 * Pre-offload: use commissionAmount (container-level estimate).
 */
export function rowCommissionDisplay(c: StatementRow): { amount: number; currency: string } {
  if (rowUsesCanonical(c)) {
    const tc = parseFloat(c.totalCommission ?? "0");
    if (tc > 0) return { amount: tc, currency: c.commissionCurrencyCode || "USD" };
  }
  return {
    amount: parseFloat(c.commissionAmount || "0"),
    currency: c.commissionCurrencyCode || "USD",
  };
}

export function useFactorySupplierStatementState() {
  const { formatDisplayDate } = useDateFormat();
  // The server reads suppliers and statements of the company in use, whatever a request names.
  const companyId = useCompany().selectedCompany?.id;
  const [supplierId, setSupplierId] = useState<string>("");
  const [estimatedRates, setEstimatedRates] = useState<Record<string, string>>({});

  const { data: me } = useQuery<AuthMe>({ queryKey: [API.auth.me.path] });
  const isAdmin = hasRolePermission(me?.role, "company.privileged");

  const {
    data: suppliers = [],
    isLoading: suppliersLoading,
    isError: suppliersFailed,
    refetch: refetchSuppliers,
  } = useQuery<ApiListRow[]>({
    queryKey: companyQueryKey(API.factory.suppliers.path, companyId),
    enabled: !!companyId,
  });
  const {
    data: statement,
    isLoading: statementLoading,
    isError: statementError,
    refetch: refetchStatement,
  } = useQuery({
    queryKey: companyQueryKey(API.factory.suppliers.path, companyId, supplierId, "statement"),
    queryFn: async () => (await factoryApiRequest("GET", `/api/factory/suppliers/${supplierId}/statement`)).json(),
    enabled: !!companyId && !!supplierId,
  });

  const getRate = (cc: string) => parseFloat(estimatedRates[cc] || (cc === "USD" ? "1" : "0")) || 0;

  /**
   * Estimated USD total uses the per-currency NET PAYABLE (outstanding to the
   * goods supplier) — not totalOwed (which includes broker commission).
   * This gives a more accurate picture of what the company still owes each supplier.
   */
  const estimatedUsdTotal = statement?.currencyGroups
    ? statement.currencyGroups.reduce((sum: number, g: CurrencyGroup) => {
        const rate = getRate(g.currencyCode);
        // netPayable is what we still owe this supplier after deducting commission and payments.
        const outstanding = parseFloat(g.netPayable || "0");
        if (outstanding <= 0) return sum;
        return sum + outstanding * rate;
      }, 0)
    : 0;

  const currenciesInStatement: string[] = statement?.currencyGroups
    ? [...new Set<string>(statement.currencyGroups.map((g: CurrencyGroup) => g.currencyCode as string))].filter(
        (c) => c !== "USD"
      )
    : [];
  return {
    suppliersFailed,
    refetchSuppliers,
    statementError,
    refetchStatement,
    companyId,
    currenciesInStatement,
    estimatedRates,
    estimatedUsdTotal,
    formatDisplayDate,
    getRate,
    isAdmin,
    setEstimatedRates,
    setSupplierId,
    statement,
    statementLoading,
    supplierId,
    suppliers,
    suppliersLoading,
  };
}

export function FactorySupplierStatementCardSection({
  companyId,
  setSupplierId,
  supplierId,
  suppliers,
  suppliersLoading,
}: Pick<
  ReturnType<typeof useFactorySupplierStatementState>,
  "companyId" | "setSupplierId" | "supplierId" | "suppliers" | "suppliersLoading"
>) {
  const { t } = useModuleTranslation(factorySuppliersCatalog);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("factory-suppliers.filters")}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex items-end gap-4 flex-wrap">
          <div className="space-y-1">
            <Label className="text-xs text-muted-foreground">{t("factory-suppliers.supplier")}</Label>
            <Select
              value={supplierId || ""}
              onValueChange={(val) => setSupplierId(val)}
              disabled={!companyId || suppliersLoading}
            >
              <SelectTrigger
                className="w-56"
                data-testid="select-supplier"
                aria-label={t("factory-suppliers.supplier")}
              >
                <SelectValue placeholder={t("factory-suppliers.selectSupplier")} />
              </SelectTrigger>
              <SelectContent>
                {suppliers.map((s) => (
                  <SelectItem key={s.id} value={String(s.id)}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
