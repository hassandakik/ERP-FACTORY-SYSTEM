import { LabelledInput, LabelledNumericInput, LabelledTextarea } from "@/components/ui/labelled-input";
import type { ClientErrorLike } from "@/lib/clientError";
/**
 * StartContractForm — extracted sub-component.
 *
 * Extracted from PropertyRentalPage.tsx during the Phase 4 god-file split.
 */
import { useRef, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { DialogFooter } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { CalendarDays } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CURRENCIES, billingDayLabel } from "../utils";
import { useApiBase } from "../shared";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { StartContractOpeningAmountField } from "./StartContractOpeningAmountField";
import { API } from "@/lib/api/endpoints";
import { getAppDate } from "@/lib/queryClientGetAppDate";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog, propertyRentalText } from "@/i18n/catalog/property-rental";

/** ZMW when the user is viewing ZMW; otherwise the company base currency when it is a lease currency, else USD. */
function defaultContractCurrency(baseCurrency: string, selectedCurrency: string, displayCurrency: string | null) {
  return displayCurrency === "ZMW" && selectedCurrency === "ZMW"
    ? "ZMW"
    : baseCurrency === "CFA" || baseCurrency === "EUR" || baseCurrency === "ZMW"
      ? baseCurrency
      : "USD";
}

/** One idempotency key per distinct create payload (see pendingCreate). */
function newContractRequestId() {
  return globalThis.crypto?.randomUUID?.() ?? `rental-contract-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function emptyContractForm(currency: string) {
  return {
    tenantName: "",
    rentalAmount: "",
    openingAmount: "",
    guaranteeAmount: "",
    guaranteePeriod: "",
    startDate: getAppDate(),
    notes: "",
    currency,
  };
}

export function StartContractForm({
  unitId,
  testIdPrefix,
  onClose,
  unitType,
}: {
  unitId: number;
  testIdPrefix: string;
  onClose: () => void;
  unitType: "WAREHOUSE" | "SHOP";
}) {
  const { t, tNode } = useModuleTranslation(propertyRentalCatalog);
  const apiBase = useApiBase();
  const { toast } = useToast();
  const { baseCurrency, selectedCurrency, displayCurrency } = useCurrencyContext();
  const defaultCurrency = defaultContractCurrency(baseCurrency, selectedCurrency, displayCurrency);
  const [form, setForm] = useState(() => emptyContractForm(defaultCurrency));
  // Create Only cannot create internal or company-linked leases (refused by the server).
  const { isCreateOnly } = useExistingRecordChangeAccess();
  const [isInternal, setIsInternal] = useState(false);
  const [linkedCompanyId, setLinkedCompanyId] = useState<number | null>(null);
  // Keep a single request identity for an exact retry, but never reuse that
  // identity if the operator changes the contract details after a failure.
  const pendingCreate = useRef<{ payload: string; requestId: string } | null>(null);

  const { data: allCompanies = [] } = useQuery<{ id: number; name: string }[]>({
    queryKey: [API.companies.list.path],
    queryFn: async () => {
      const res = await fetch(API.companies.list.path, { credentials: "include" });
      if (!res.ok) throw new Error(propertyRentalText("property-rental.failedToLoadCompanies"));
      return res.json();
    },
    enabled: unitType === "SHOP" && apiBase === "/api/factory/rental" && !isCreateOnly,
  });

  const start = useMutation({
    mutationFn: () => {
      const payload = {
        ...form,
        openingAmount: form.openingAmount.trim() || null,
        guaranteeAmount: form.guaranteeAmount.trim() || "0",
        unitId,
        isInternal,
        ...(unitType === "SHOP" && apiBase === "/api/factory/rental" && isInternal ? { linkedCompanyId } : {}),
      };
      const fingerprint = JSON.stringify(payload);
      if (pendingCreate.current?.payload !== fingerprint) {
        pendingCreate.current = { payload: fingerprint, requestId: newContractRequestId() };
      }
      return apiRequest("POST", apiBase + "/contracts", {
        ...payload,
        clientRequestId: pendingCreate.current.requestId,
      });
    },
    onSuccess: () => {
      pendingCreate.current = null;
      toast({ title: t("property-rental.contractStarted") });
      void queryClient.invalidateQueries({ queryKey: [apiBase + "/units"] });
      onClose();
    },
    onError: (e: ClientErrorLike) => {
      // A contract insert may have committed before a later ledger-row error.
      // Refetch the unit so the operator cannot keep working from stale "Vacant" state.
      void queryClient.invalidateQueries({ queryKey: [apiBase + "/units"] });
      toast({ title: t("property-rental.saveFailed"), description: e.message, variant: "destructive" });
    },
  });
  const renderButton = () => (
    <Button
      onClick={() => start.mutate()}
      disabled={!form.tenantName || !form.rentalAmount || start.isPending}
      data-testid={`button-${testIdPrefix}-start-contract`}
    >
      {start.isPending ? t("property-rental.starting") : t("property-rental.startContract")}
    </Button>
  );
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">{t("property-rental.thisUnitIsVacant")}</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <LabelledInput
          label={t("property-rental.tenantName")}
          wrapperClassName=""
          value={form.tenantName}
          onChange={(e) => setForm((f) => ({ ...f, tenantName: e.target.value }))}
          data-testid={`input-${testIdPrefix}-tenant-name`}
        />
        <LabelledInput
          label={t("property-rental.startDate")}
          wrapperClassName=""
          type="date"
          value={form.startDate}
          onChange={(e) => setForm((f) => ({ ...f, startDate: e.target.value }))}
          data-testid={`input-${testIdPrefix}-start-date`}
        >
          {form.startDate && (
            <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
              <CalendarDays className="h-3 w-3 shrink-0" />
              {tNode("property-rental.chargesOnThe", { billingDayLabel: billingDayLabel(form.startDate) })}
            </p>
          )}
        </LabelledInput>
        <div>
          <Label>{t("property-rental.currency")}</Label>
          <Select value={form.currency} onValueChange={(v) => setForm((f) => ({ ...f, currency: v }))}>
            <SelectTrigger
              className="w-full"
              data-testid={`select-${testIdPrefix}-contract-currency`}
              aria-label={t("property-rental.currency")}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CURRENCIES.map((c) => (
                <SelectItem key={c} value={c}>
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <LabelledNumericInput
          label={t("property-rental.monthlyRentalAmount")}
          wrapperClassName=""
          step="0.01"
          value={form.rentalAmount}
          onChange={(e) => setForm((f) => ({ ...f, rentalAmount: e.target.value }))}
          data-testid={`input-${testIdPrefix}-rental-amount`}
        />
        <StartContractOpeningAmountField testIdPrefix={testIdPrefix} form={form} setForm={setForm} />
        <LabelledNumericInput
          label={t("property-rental.guaranteeAmount")}
          wrapperClassName=""
          step="0.01"
          value={form.guaranteeAmount}
          onChange={(e) => setForm((f) => ({ ...f, guaranteeAmount: e.target.value }))}
          data-testid={`input-${testIdPrefix}-guarantee-amount`}
        />
        <LabelledInput
          label={t("property-rental.guaranteePeriod")}
          wrapperClassName=""
          value={form.guaranteePeriod}
          onChange={(e) => setForm((f) => ({ ...f, guaranteePeriod: e.target.value }))}
          placeholder={t("property-rental.eG3Months")}
          data-testid={`input-${testIdPrefix}-guarantee-period`}
        />
        <LabelledTextarea
          label={t("property-rental.notes")}
          wrapperClassName="sm:col-span-2"
          rows={2}
          value={form.notes}
          onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
          data-testid={`input-${testIdPrefix}-contract-notes`}
        />
        {!isCreateOnly && (unitType === "WAREHOUSE" || (unitType === "SHOP" && apiBase === "/api/factory/rental")) && (
          <div className="sm:col-span-2 flex items-center gap-3 rounded-md border p-3 bg-violet-50 dark:bg-violet-950/20">
            <Switch
              id={`switch-${testIdPrefix}-internal`}
              checked={isInternal}
              onCheckedChange={setIsInternal}
              data-testid={`switch-${testIdPrefix}-internal`}
            />
            <div>
              <Label htmlFor={`switch-${testIdPrefix}-internal`} className="font-semibold cursor-pointer">
                {t("property-rental.internalLease")}
              </Label>
              <p className="text-xs text-muted-foreground mt-0.5">
                {unitType === "SHOP"
                  ? t("property-rental.showThisFactoryShop2")
                  : t("property-rental.thisWarehouseIsOccupied")}
              </p>
            </div>
          </div>
        )}
        {!isCreateOnly && unitType === "SHOP" && apiBase === "/api/factory/rental" && isInternal && (
          <div className="sm:col-span-2 space-y-2 rounded-md border p-3">
            <Label>{t("property-rental.propertiesCompanyOptional")}</Label>
            <p className="text-xs text-muted-foreground">{t("property-rental.leaveEmptyToShow")}</p>
            <Select
              value={linkedCompanyId === null ? "none" : String(linkedCompanyId)}
              onValueChange={(value) => setLinkedCompanyId(value === "none" ? null : Number(value))}
            >
              <SelectTrigger
                aria-label={t("property-rental.propertiesCompanyOptional")}
                data-testid={`select-${testIdPrefix}-internal-target`}
              >
                <SelectValue placeholder={t("property-rental.sameCompany")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">{t("property-rental.sameCompany")}</SelectItem>
                {allCompanies.map((company) => (
                  <SelectItem key={company.id} value={String(company.id)}>
                    {company.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          {t("property-rental.cancel")}
        </Button>
        {renderButton()}
      </DialogFooter>
    </div>
  );
}

// ──────────────────────────────────────────────────────────
// REUSABLE: ACCOUNT SEARCH SELECT
// ──────────────────────────────────────────────────────────
