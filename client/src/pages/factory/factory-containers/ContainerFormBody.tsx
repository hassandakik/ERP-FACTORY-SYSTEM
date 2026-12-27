import { AlertTriangle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { FactorySupplier } from "@shared/schema";
import type { ApiListRow } from "@shared/apiTypes";
import { ContainerFormCharges } from "./ContainerFormCharges";
import { ContainerFormPricing } from "./ContainerFormPricing";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryContainersCatalog, factoryContainersText } from "@/i18n/catalog/factory-containers";

type FormData = {
  containerNumber: string;
  supplierId: string;
  origin: string;
  totalKg: string;
  ratePerKg: string;
  arrivalDate: string;
  notes: string;
  status: string;
  commissionAmount: string;
  commissionCurrencyCode: string;
  commissionAccountId: string;
  commissionSupplierId: string;
  commissionNotes: string;
  freight: string;
  freightCurrencyCode: string;
  freightAccountId: string;
  freightPaidBy: "supplier" | "own";
  freightSupplierId: string;
  freightOwnAccountId: string;
  otherCharges: string;
  otherChargesAccountId: string;
};

export type OtherChargeLine = { amount: string; currencyCode: string; ledgerAccountId: string; narration: string };

export interface ContainerFormBodyProps {
  formData: FormData;
  setFormData: React.Dispatch<React.SetStateAction<FormData>>;
  currency: string;
  setCurrency: (v: string) => void;
  fxRate: string;
  setFxRate: (v: string) => void;
  fxRateSource: "auto" | "manual";
  setFxRateSource: (v: "auto" | "manual") => void;
  fxEffectiveDate: string;
  fxIsSuggestion: boolean;
  otherChargeLines: OtherChargeLine[];
  setOtherChargeLines: React.Dispatch<React.SetStateAction<OtherChargeLine[]>>;
  activeSuppliers: FactorySupplier[];
  selectedSupplier: FactorySupplier | null;
  brokerMismatch: boolean | null | undefined;
  ledgerAccounts: ApiListRow[];
}

const ARRIVAL_INPUT = {
  get "aria-label"() {
    return factoryContainersText("factory-containers.arrivalDate");
  },
  "data-testid": "input-container-arrival",
} as const;

export function ContainerFormBody({
  formData,
  setFormData,
  currency,
  setCurrency,
  fxRate,
  setFxRate,
  fxRateSource,
  setFxRateSource,
  fxEffectiveDate,
  fxIsSuggestion,
  otherChargeLines,
  setOtherChargeLines,
  activeSuppliers,
  selectedSupplier,
  brokerMismatch,
  ledgerAccounts,
}: ContainerFormBodyProps) {
  const { t, tNode } = useModuleTranslation(factoryContainersCatalog);
  const updateOtherChargeLine = (idx: number, field: keyof OtherChargeLine, value: string) =>
    setOtherChargeLines((prev) => prev.map((l, i) => (i === idx ? { ...l, [field]: value } : l)));

  return (
    <div className="max-h-[62vh] overflow-y-auto space-y-6 pe-1 max-sm:max-h-none max-sm:overflow-visible">
      {/* ── Section 1: Basic ───────────────────────────────────────────── */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <p className="text-sm font-semibold">{t("factory-containers.basic")}</p>
          <Separator className="flex-1" />
        </div>
        <ContainerNumberSection formData={formData} setFormData={setFormData} />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <Label>{t("factory-containers.arrivalDate")}</Label>
            <Input
              type="date"
              value={formData.arrivalDate}
              onChange={(e) => setFormData((f) => ({ ...f, arrivalDate: e.target.value }))}
              {...ARRIVAL_INPUT}
            />
          </div>
          <div>
            <Label>{t("factory-containers.status")}</Label>
            <Select value={formData.status} onValueChange={(val) => setFormData((f) => ({ ...f, status: val }))}>
              <SelectTrigger aria-label={t("factory-containers.status")} data-testid="select-container-status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="PENDING">{t("factory-containers.pending")}</SelectItem>
                <SelectItem value="IN_TRANSIT">{t("factory-containers.inTransit")}</SelectItem>
                <SelectItem value="AVAILABLE">{t("factory-containers.available")}</SelectItem>
                <SelectItem value="OFFLOADED">{t("factory-containers.offloaded")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      {/* ── Section 2: Supplier & Broker ───────────────────────────────── */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <p className="text-sm font-semibold">{t("factory-containers.supplierBroker")}</p>
          <Separator className="flex-1" />
        </div>
        <div>
          <Label>
            {t("factory-containers.brokerCommissionTo")}{" "}
            <span className="text-muted-foreground text-xs font-normal">{t("factory-containers.optional")}</span>
          </Label>
          <Select
            value={formData.commissionSupplierId || "__none__"}
            onValueChange={(val) => {
              const newBroker = val === "__none__" ? "" : val;
              setFormData((f) => ({
                ...f,
                commissionSupplierId: newBroker,
                commissionAccountId: newBroker === f.commissionSupplierId ? f.commissionAccountId : "",
              }));
            }}
          >
            <SelectTrigger aria-label={t("factory-containers.broker")} data-testid="select-container-broker">
              <SelectValue placeholder={t("factory-containers.selectBroker")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">{t("factory-containers.none")}</SelectItem>
              {activeSuppliers.map((s) => (
                <SelectItem key={s.id} value={s.id.toString()}>
                  {s.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label>{t("factory-containers.purchaseSupplier")}</Label>
          <Select
            value={formData.supplierId || "__none__"}
            onValueChange={(val) => {
              const supplierId = val === "__none__" ? "" : val;
              const supplier = activeSuppliers.find((s) => String(s.id) === supplierId);
              const commissionSupplierId = supplier?.parentId ? String(supplier.parentId) : "";
              setFormData((f) =>
                supplierId === f.supplierId
                  ? f
                  : {
                      ...f,
                      supplierId,
                      commissionSupplierId,
                      commissionAccountId: commissionSupplierId === f.commissionSupplierId ? f.commissionAccountId : "",
                    }
              );
            }}
          >
            <SelectTrigger
              aria-label={t("factory-containers.purchaseSupplier")}
              data-testid="select-container-supplier"
            >
              <SelectValue placeholder={t("factory-containers.selectSupplier")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">{t("factory-containers.none")}</SelectItem>
              {activeSuppliers.map((s) => (
                <SelectItem key={s.id} value={s.id.toString()}>
                  {s.name}
                  {s.parentId ? ` ${t("factory-containers.linked")}` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {formData.commissionSupplierId && (
            <p className="text-xs text-muted-foreground mt-1">{t("factory-containers.changingThePurchaseSupplier")}</p>
          )}
        </div>
        {selectedSupplier?.parentId && !brokerMismatch && formData.commissionSupplierId && (
          <div className="rounded-md bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
            {tNode("factory-containers.linkedToBroker", {
              name: (
                <span className="font-medium text-foreground">
                  {activeSuppliers.find((s) => s.id === selectedSupplier.parentId)?.name ??
                    `#${selectedSupplier.parentId}`}
                </span>
              ),
            })}
          </div>
        )}
        {brokerMismatch && (
          <div className="rounded-md border border-warning-soft-border bg-warning-soft px-3 py-2 text-sm text-warning-soft-foreground flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
            <span>
              {tNode("factory-containers.thisSupplierBelongsTo", {
                name: (
                  <strong>
                    {activeSuppliers.find((s) => s.id === selectedSupplier?.parentId)?.name ??
                      t("factory-containers.brokerNumber", { id: String(selectedSupplier?.parentId) })}
                  </strong>
                ),
              })}
            </span>
          </div>
        )}
      </div>

      {/* ── Section 3: Money & Commission ──────────────────────────────── */}
      <ContainerFormPricing
        formData={formData}
        setFormData={setFormData}
        fxRate={fxRate}
        currency={currency}
        setCurrency={setCurrency}
        fxRateSource={fxRateSource}
        fxEffectiveDate={fxEffectiveDate}
        setFxRateSource={setFxRateSource}
        setFxRate={setFxRate}
        fxIsSuggestion={fxIsSuggestion}
        ledgerAccounts={ledgerAccounts}
      />

      {/* ── Section 4: Freight & Other Charges ─────────────────────────── */}
      <ContainerFormCharges
        updateOtherChargeLine={updateOtherChargeLine}
        formData={formData}
        setFormData={setFormData}
        ledgerAccounts={ledgerAccounts}
        activeSuppliers={activeSuppliers}
        setOtherChargeLines={setOtherChargeLines}
        currency={currency}
        otherChargeLines={otherChargeLines}
      />
    </div>
  );
}

function ContainerNumberSection({
  formData,
  setFormData,
}: {
  formData: ContainerFormBodyProps["formData"];
  setFormData: ContainerFormBodyProps["setFormData"];
}) {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  return (
    <div>
      <Label>{t("factory-containers.containerNumber")}</Label>
      <Input
        value={formData.containerNumber}
        onChange={(e) => setFormData((f) => ({ ...f, containerNumber: e.target.value }))}
        placeholder={t("factory-containers.eGCntr2024")}
        data-testid="input-container-number"
      />
    </div>
  );
}
