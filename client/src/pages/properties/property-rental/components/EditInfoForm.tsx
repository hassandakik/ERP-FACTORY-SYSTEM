import { useSaveAction } from "@/hooks/use-save-action";
import { LabelledInput, LabelledNumericInput } from "@/components/ui/labelled-input";
import type { ClientErrorLike } from "@/lib/clientError";
/**
 * EditInfoForm — extracted sub-component.
 *
 * Extracted from PropertyRentalPage.tsx during the Phase 4 god-file split.
 */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CalendarDays } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import type { Contract, Unit } from "../types";
import { billingDayLabel } from "../utils";
import { useApiBase } from "../shared";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog, propertyRentalText } from "@/i18n/catalog/property-rental";

export // ──────────────────────────────────────────────────────────
// TAB: EDIT CONTRACT INFO
// ──────────────────────────────────────────────────────────
function EditInfoForm({
  contract,
  testIdPrefix,
  unitId,
  unit,
  unitType,
}: {
  contract: Contract;
  testIdPrefix: string;
  unitId: number;
  unit: Unit;
  unitType: "WAREHOUSE" | "SHOP";
}) {
  const { t, tNode } = useModuleTranslation(propertyRentalCatalog);
  const apiBase = useApiBase();
  const [tenantName, setTenantName] = useState(contract.tenantName);
  const [startDate, setStartDate] = useState(
    contract.startDate ? new Date(contract.startDate).toISOString().slice(0, 10) : ""
  );
  const [guaranteeAmount, setGuaranteeAmount] = useState(contract.guaranteeAmount ?? "");
  const [guaranteePeriod, setGuaranteePeriod] = useState(contract.guaranteePeriod ?? "");
  const [unitNumber, setUnitNumber] = useState(unit.unitNumber);
  const [dimensions, setDimensions] = useState(unit.dimensions ?? "");
  const [isInternal, setIsInternal] = useState(contract.isInternal ?? false);
  const [linkedCompanyId, setLinkedCompanyId] = useState<number | null>(contract.linkedCompanyId ?? null);

  const { data: allCompanies = [] } = useQuery<{ id: number; name: string }[]>({
    queryKey: [API.companies.list.path],
    queryFn: async () => {
      const res = await fetch(API.companies.list.path, { credentials: "include" });
      if (!res.ok) throw new Error(propertyRentalText("property-rental.failedToLoadCompanies"));
      return res.json();
    },
  });

  const saveContract = useSaveAction({
    mutationFn: () =>
      apiRequest("PATCH", `${apiBase}/contracts/${contract.id}/info`, {
        tenantName,
        startDate,
        guaranteeAmount,
        guaranteePeriod,
        isInternal,
        linkedCompanyId,
      }),
    invalidate: [[apiBase + "/units"], [apiBase + "/units", unitId, "detail"]],
    success: t("property-rental.contractInfoUpdated"),
    errorTitle: t("property-rental.updateFailed"),
  });

  const saveUnit = useSaveAction({
    mutationFn: () => apiRequest("PATCH", `${apiBase}/units/${unitId}`, { unitNumber, dimensions: dimensions || null }),
    invalidate: [[apiBase + "/units"]],
    success: t("property-rental.unitNameUpdated"),
    errorTitle: t("property-rental.updateFailed"),
  });

  const contractTenant = () =>
    tenantName !== contract.tenantName ||
    startDate !== (contract.startDate ? new Date(contract.startDate).toISOString().slice(0, 10) : "") ||
    guaranteeAmount !== (contract.guaranteeAmount ?? "") ||
    guaranteePeriod !== (contract.guaranteePeriod ?? "") ||
    isInternal !== (contract.isInternal ?? false);
  const contractChanged = contractTenant() || linkedCompanyId !== (contract.linkedCompanyId ?? null);
  const unitChanged = hasUnitChanged(unitNumber, unit, dimensions);

  const renderButton = () => (
    <Button
      onClick={() => saveUnit.mutate()}
      disabled={!unitChanged || !unitNumber || saveUnit.isPending}
      data-testid={`button-${testIdPrefix}-save-unit`}
    >
      {saveUnit.isPending ? t("property-rental.saving") : t("property-rental.saveUnitInfo")}
    </Button>
  );
  return (
    <div className="space-y-5 pt-3">
      <div className="space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {t("property-rental.unit2")}
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <LabelledInput
            label={t("property-rental.unitName")}
            wrapperClassName=""
            value={unitNumber}
            onChange={(e) => setUnitNumber(e.target.value.toUpperCase())}
            data-testid={`input-${testIdPrefix}-edit-unit-number`}
          />
          <LabelledInput
            label={t("property-rental.dimensions")}
            wrapperClassName=""
            value={dimensions}
            onChange={(e) => setDimensions(e.target.value)}
            placeholder="e.g. 35 X 12"
            data-testid={`input-${testIdPrefix}-edit-dimensions`}
          />
        </div>
        <div className="flex justify-end">{renderButton()}</div>
      </div>
      <div className="border-t pt-4 space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {t("property-rental.contract2")}
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <LabelledInput
            label={t("property-rental.tenantName")}
            wrapperClassName=""
            value={tenantName}
            onChange={(e) => setTenantName(e.target.value)}
            data-testid={`input-${testIdPrefix}-edit-tenant`}
          />
          <LabelledInput
            label={t("property-rental.startDate")}
            wrapperClassName=""
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            data-testid={`input-${testIdPrefix}-edit-start-date`}
          >
            {startDate && (
              <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
                <CalendarDays className="h-3 w-3 shrink-0" />
                {tNode("property-rental.chargesOnThe", { billingDayLabel: billingDayLabel(startDate) })}
              </p>
            )}
          </LabelledInput>
          <LabelledNumericInput
            label={t("property-rental.guaranteeAmount")}
            wrapperClassName=""
            step="0.01"
            value={guaranteeAmount}
            onChange={(e) => setGuaranteeAmount(e.target.value)}
            data-testid={`input-${testIdPrefix}-edit-guarantee`}
          />
          <LabelledInput
            label={t("property-rental.guaranteePeriod")}
            wrapperClassName=""
            value={guaranteePeriod}
            onChange={(e) => setGuaranteePeriod(e.target.value)}
            placeholder={t("property-rental.eG3Months")}
            data-testid={`input-${testIdPrefix}-edit-guarantee-period`}
          />
        </div>
        {(unitType === "WAREHOUSE" || (unitType === "SHOP" && apiBase === "/api/factory/rental")) && (
          <div className="flex items-center gap-3 rounded-md border p-3 bg-violet-50 dark:bg-violet-950/20 mt-2">
            <Switch
              id={`switch-edit-${testIdPrefix}-internal`}
              checked={isInternal}
              onCheckedChange={setIsInternal}
              data-testid={`switch-edit-${testIdPrefix}-internal`}
            />
            <div>
              <Label htmlFor={`switch-edit-${testIdPrefix}-internal`} className="font-semibold cursor-pointer">
                {t("property-rental.internalLease")}
              </Label>
              <p className="text-xs text-muted-foreground mt-0.5">
                {unitType === "SHOP" ? t("property-rental.showThisFactoryShop") : t("property-rental.toggleOnToMake")}
              </p>
            </div>
          </div>
        )}
        <div className="rounded-md border p-3 bg-sky-50 dark:bg-sky-950/20 space-y-2 mt-2">
          <div>
            <Label className="font-semibold">{t("property-rental.shareWithCompany")}</Label>
            <p className="text-xs text-muted-foreground mt-0.5">{t("property-rental.theSelectedCompanyWill")}</p>
          </div>
          <Select
            value={linkedCompanyId !== null ? String(linkedCompanyId) : "none"}
            onValueChange={(v) => setLinkedCompanyId(v === "none" ? null : Number(v))}
            data-testid={`select-${testIdPrefix}-linked-company`}
          >
            <SelectTrigger className="w-full" aria-label={t("property-rental.shareWithCompany")}>
              <SelectValue placeholder={t("property-rental.noSharing")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">{t("property-rental.noSharing")}</SelectItem>
              {allCompanies.map((c) => (
                <SelectItem key={c.id} value={String(c.id)}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <DialogFooter>
          <Button
            onClick={() => saveContract.mutate()}
            disabled={hasContractChanged(contractChanged, tenantName, startDate, saveContract)}
            data-testid={`button-${testIdPrefix}-save-info`}
          >
            {saveContract.isPending ? t("property-rental.saving") : t("property-rental.saveContractInfo")}
          </Button>
        </DialogFooter>
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────
// LEDGER VIEW / STATEMENT
// ──────────────────────────────────────────────────────────

function hasUnitChanged(unitNumber: string, unit: Unit, dimensions: string) {
  return unitNumber !== unit.unitNumber || dimensions !== (unit.dimensions ?? "");
}

function hasContractChanged(
  contractChanged: boolean,
  tenantName: string,
  startDate: string,
  saveContract: import("@tanstack/react-query").UseMutationResult<Response, ClientErrorLike, void, unknown>
) {
  return !contractChanged || !tenantName || !startDate || saveContract.isPending;
}
