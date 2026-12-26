import { ArrowLeft, Building2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FACTORY_MOBILE_ACTION_BAR_CLEARANCE, FactoryMobileActionBar } from "@/components/ui/factory-mobile";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/PageHeader";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatNumber } from "@/lib/formatNumber";
import { useFactoryContainerCreateState } from "./useFactoryContainerCreateState";
import { FactoryContainerCreateCardSection } from "./FactoryContainerCreateCardSection";
import { FactoryContainerCreateCard } from "./FactoryContainerCreateCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryContainersCatalog, factoryContainersText } from "@/i18n/catalog/factory-containers";

const BACK_BUTTON = {
  variant: "ghost",
  size: "icon",
  get "aria-label"() {
    return factoryContainersText("factory-containers.back");
  },
  "data-testid": "button-back",
} as const;

export default function FactoryContainerCreate() {
  const { t, tNode } = useModuleTranslation(factoryContainersCatalog);
  const {
    canSubmit,
    commissionAmt2,
    commissionCcy,
    commissionFxRate,
    commissionFxRateDate,
    commissionFxRateLoading,
    createMutation,
    currency,
    filteredSupplierList,
    formData,
    fxRate,
    fxRateLoading,
    isCreateOnly,
    ledgerAccounts,
    linkedBroker,
    navigate,
    otherChargeLines,
    ratePerKg,
    removeOtherChargeLine,
    setCurrency,
    setFormData,
    setOtherChargeLines,
    setRatePerKg,
    setTotalKg,
    totalKg,
    updateOtherChargeLine,
  } = useFactoryContainerCreateState();

  return (
    <div className={`mx-auto max-w-2xl space-y-6 ${FACTORY_MOBILE_ACTION_BAR_CLEARANCE} sm:p-6`}>
      <div className="flex items-center gap-3">
        <Button {...BACK_BUTTON} onClick={() => navigate("/factory/containers")}>
          <ArrowLeft className="h-4 w-4 rtl:-scale-x-100" />
        </Button>
        <div>
          <PageHeader
            title={t("factory-containers.addFactoryContainer")}
            subtitle={t("factory-containers.trackANewIncoming")}
          />
        </div>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">{t("factory-containers.basic")}</CardTitle>
        </CardHeader>
        <ContainerNumberSection formData={formData} setFormData={setFormData} />
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">{t("factory-containers.supplier")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Purchase Supplier — always shown first */}
          <div>
            <Label>{t("factory-containers.purchaseSupplier")}</Label>
            <Select
              value={formData.supplierId || "__none__"}
              onValueChange={(val) => setFormData({ ...formData, supplierId: val === "__none__" ? "" : val })}
            >
              <SelectTrigger
                aria-label={t("factory-containers.purchaseSupplier")}
                data-testid="select-container-supplier"
              >
                <SelectValue placeholder={t("factory-containers.selectSupplier")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">{t("factory-containers.none")}</SelectItem>
                {filteredSupplierList.map((s) => (
                  <SelectItem key={s.id} value={s.id.toString()}>
                    {s.name}
                    {s.parentId ? ` ${t("factory-containers.linked")}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Only show broker row when the selected supplier is linked to one */}
          {linkedBroker && (
            <div className="rounded-md bg-muted/50 px-3 py-2 text-sm flex items-center gap-2">
              <Building2 className="h-4 w-4 text-muted-foreground shrink-0" />
              <span className="text-muted-foreground">
                {tNode("factory-containers.linkedBroker", {
                  name: <span className="font-medium text-foreground">{linkedBroker.name}</span>,
                })}
              </span>
            </div>
          )}
        </CardContent>
      </Card>

      <FactoryContainerCreateCard
        commissionAmt2={commissionAmt2}
        commissionCcy={commissionCcy}
        commissionFxRate={commissionFxRate}
        commissionFxRateDate={commissionFxRateDate}
        commissionFxRateLoading={commissionFxRateLoading}
        currency={currency}
        formData={formData}
        fxRate={fxRate}
        fxRateLoading={fxRateLoading}
        linkedBroker={linkedBroker}
        ratePerKg={ratePerKg}
        setCurrency={setCurrency}
        setFormData={setFormData}
        setRatePerKg={setRatePerKg}
        setTotalKg={setTotalKg}
        totalKg={totalKg}
      />

      <FactoryContainerCreateCardSection
        currency={currency}
        formData={formData}
        ledgerAccounts={ledgerAccounts}
        otherChargeLines={otherChargeLines}
        removeOtherChargeLine={removeOtherChargeLine}
        setFormData={setFormData}
        setOtherChargeLines={setOtherChargeLines}
        updateOtherChargeLine={updateOtherChargeLine}
      />

      {/* ── Grand Total Summary Bar ───────────────────────────────────────────── */}
      {(() => {
        const totals: Record<string, number> = {};
        const add = (cc: string, amt: string) => {
          const v = parseFloat(amt || "0");
          if (v > 0) totals[cc] = (totals[cc] || 0) + v;
        };
        // Container purchase value
        const kg = parseFloat(totalKg || "0");
        const rate = parseFloat(ratePerKg || "0");
        if (kg > 0 && rate > 0) totals[currency] = (totals[currency] || 0) + kg * rate;
        // Freight
        add(formData.freightCurrencyCode || currency, formData.freight);
        // Commission
        add(formData.commissionCurrencyCode || currency, formData.commissionAmount);
        // Other charges
        for (const l of otherChargeLines) add(l.currencyCode || currency, l.amount);

        const entries = Object.entries(totals).sort(([a], [b]) =>
          a === currency ? -1 : b === currency ? 1 : a.localeCompare(b)
        );
        if (entries.length === 0) return null;
        return (
          <div className="rounded-md border bg-muted/30 px-4 py-3 flex flex-wrap items-center gap-x-6 gap-y-2">
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
              {t("factory-containers.containerTotal")}
            </span>
            {entries.map(([cc, amt]) => (
              <div key={cc} className="flex items-baseline gap-1">
                <span className="text-xs text-muted-foreground">{cc}</span>
                <span className="text-lg font-bold tabular-nums">{formatNumber(amt)}</span>
              </div>
            ))}
          </div>
        );
      })()}

      {/* Phones pin Cancel / Create above the home indicator; sm+ keeps the right-aligned row. */}
      <FactoryMobileActionBar className="sm:gap-3 sm:pb-6" data-testid="container-create-actions">
        <Button variant="outline" onClick={() => navigate("/factory/containers")} data-testid="button-cancel">
          {t("factory-containers.cancel")}
        </Button>
        <Button
          onClick={() => createMutation.mutate()}
          disabled={!canSubmit || isCreateOnly}
          title={isCreateOnly ? t("factory-containers.yourRoleCannotCreate") : undefined}
          data-testid="button-create-container"
        >
          {createMutation.isPending ? t("factory-containers.creating") : t("factory-containers.createContainer")}
        </Button>
      </FactoryMobileActionBar>
    </div>
  );
}

function ContainerNumberSection({
  formData,
  setFormData,
}: {
  formData: ReturnType<typeof useFactoryContainerCreateState>["formData"];
  setFormData: ReturnType<typeof useFactoryContainerCreateState>["setFormData"];
}) {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  return (
    <CardContent className="space-y-4">
      <div>
        <Label>
          {t("factory-containers.containerNumber2")} <span className="text-destructive">*</span>
        </Label>
        <Input
          value={formData.containerNumber}
          onChange={(e) => setFormData({ ...formData, containerNumber: e.target.value })}
          placeholder={t("factory-containers.eGCntr2024")}
          data-testid="input-container-number"
        />
      </div>
      <div>
        <Label>
          {t("factory-containers.notes")}{" "}
          <span className="text-muted-foreground text-xs font-normal">{t("factory-containers.optional")}</span>
        </Label>
        <Input
          value={formData.notes}
          onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
          placeholder={t("factory-containers.additionalNotes")}
          data-testid="input-container-notes"
        />
      </div>
    </CardContent>
  );
}
