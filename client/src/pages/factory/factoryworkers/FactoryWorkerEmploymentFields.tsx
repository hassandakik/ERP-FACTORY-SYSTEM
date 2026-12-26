// Extracted from ./FactoryWorkerFormFields.tsx
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { useFactoryWorkersModel } from "./useFactoryWorkersModel";
import { PersonField } from "../people/PersonField";
import { PersonFormSection } from "../people/PersonFormDialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";

export interface FactoryWorkersModelProps {
  model: ReturnType<typeof useFactoryWorkersModel>;
}

export function FactoryWorkerEmploymentFields({
  formData,
  updateField,
}: {
  formData: FactoryWorkersModelProps["model"]["formData"];
  updateField: (field: string, value: string | number) => void;
}) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <PersonFormSection title={t("factory-staff.employment")}>
      <PositionSection formData={formData} updateField={updateField} />
      <PersonField
        id="input-department"
        label={t("factory-staff.department")}
        value={formData.department}
        onValueChange={(v) => updateField("department", v)}
        data-test
      />
      <PersonField
        id="input-dateJoined"
        label={t("factory-staff.dateJoined")}
        type="date"
        value={formData.dateJoined}
        onValueChange={(v) => updateField("dateJoined", v)}
        data-test
      />
      <PersonField
        id="input-contractStartDate"
        label={t("factory-staff.contractStart")}
        type="date"
        value={formData.contractStartDate}
        onValueChange={(v) => updateField("contractStartDate", v)}
        data-test
      />
      <div className="space-y-1">
        <Label className="text-xs" htmlFor="select-salaryType">
          {t("factory-staff.salaryType")}
        </Label>
        <Select value={formData.salaryType} onValueChange={(v) => updateField("salaryType", v)}>
          <SelectTrigger id="select-salaryType" data-testid="select-salaryType">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="Monthly">{t("factory-staff.monthly")}</SelectItem>
            <SelectItem value="Daily">{t("factory-staff.daily")}</SelectItem>
            <SelectItem value="Per Bale">{t("factory-staff.perBale")}</SelectItem>
            <SelectItem value="Per KG">{t("factory-staff.perKg")}</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <PersonField
        id="input-baseSalary"
        label={t("factory-staff.baseSalary")}
        step="0.01"
        value={formData.baseSalary}
        onValueChange={(v) => updateField("baseSalary", v)}
        data-test
      />
      <PersonField
        id="input-transportAllowance"
        label={t("factory-staff.transportAllowanceMonthly")}
        step="0.01"
        value={formData.transportAllowance}
        onValueChange={(v) => updateField("transportAllowance", v)}
        data-test
      />
      <PersonField
        id="input-perBaleRate"
        label={t("factory-staff.perBaleRate")}
        step="0.0001"
        value={formData.perBaleRate}
        onValueChange={(v) => updateField("perBaleRate", v)}
        data-test
      />
      <PersonField
        id="input-perKgRate"
        label={t("factory-staff.perKgRate")}
        step="0.0001"
        value={formData.perKgRate}
        onValueChange={(v) => updateField("perKgRate", v)}
        data-test
      />
      <div className="space-y-1">
        <Label className="text-xs" htmlFor="select-payFrequency">
          {t("factory-staff.payFrequency")}
        </Label>
        <Select value={formData.payFrequency} onValueChange={(v) => updateField("payFrequency", v)}>
          <SelectTrigger id="select-payFrequency" data-testid="select-payFrequency">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="Monthly">{t("factory-staff.monthly")}</SelectItem>
            <SelectItem value="Weekly">{t("factory-staff.weekly")}</SelectItem>
            <SelectItem value="Bi-Weekly">{t("factory-staff.biWeekly")}</SelectItem>
            <SelectItem value="Hourly">{t("factory-staff.hourly")}</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {formData.payFrequency === "Weekly" && (
        <PersonField
          id="input-weeklySalary"
          label={t("factory-staff.weeklySalary")}
          step="0.01"
          value={formData.weeklySalary}
          onValueChange={(v) => updateField("weeklySalary", v)}
          data-test
        />
      )}
      {formData.payFrequency === "Bi-Weekly" && (
        <PersonField
          id="input-biWeeklySalary"
          label={t("factory-staff.biWeeklySalary")}
          step="0.01"
          value={formData.biWeeklySalary}
          onValueChange={(v) => updateField("biWeeklySalary", v)}
          data-test
        />
      )}
      {formData.payFrequency === "Hourly" && (
        <PersonField
          id="input-hourlyRate"
          label={t("factory-staff.hourlyRate")}
          step="0.0001"
          value={formData.hourlyRate}
          onValueChange={(v) => updateField("hourlyRate", v)}
          data-test
        />
      )}
      <div className="space-y-1">
        <Label className="text-xs" htmlFor="select-paymentMethod">
          {t("factory-staff.paymentMethod")}
        </Label>
        <Select value={formData.paymentMethod} onValueChange={(v) => updateField("paymentMethod", v)}>
          <SelectTrigger id="select-paymentMethod" data-testid="select-paymentMethod">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="Cash">{t("factory-staff.cash")}</SelectItem>
            <SelectItem value="Bank">{t("factory-staff.bank")}</SelectItem>
            <SelectItem value="Transfer">{t("factory-staff.transfer")}</SelectItem>
          </SelectContent>
        </Select>
      </div>
    </PersonFormSection>
  );
}

function PositionSection({
  formData,
  updateField,
}: {
  formData: FactoryWorkersModelProps["model"]["formData"];
  updateField: (field: string, value: string | number) => void;
}) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <PersonField
      id="input-position"
      label={t("factory-staff.position")}
      value={formData.position}
      onValueChange={(v) => updateField("position", v)}
      data-test
    />
  );
}
