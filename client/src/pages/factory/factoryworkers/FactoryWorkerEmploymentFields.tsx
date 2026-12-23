// Extracted from ./FactoryWorkerFormFields.tsx
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { useFactoryWorkersModel } from "./useFactoryWorkersModel";
import { PersonField } from "../people/PersonField";
import { PersonFormSection } from "../people/PersonFormDialog";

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
  return (
    <PersonFormSection title="Employment">
      <PersonField
        id="input-position"
        label="Position"
        value={formData.position}
        onValueChange={(v) => updateField("position", v)}
        data-test
      />
      <PersonField
        id="input-department"
        label="Department"
        value={formData.department}
        onValueChange={(v) => updateField("department", v)}
        data-test
      />
      <PersonField
        id="input-dateJoined"
        label="Date Joined"
        type="date"
        value={formData.dateJoined}
        onValueChange={(v) => updateField("dateJoined", v)}
        data-test
      />
      <PersonField
        id="input-contractStartDate"
        label="Contract Start"
        type="date"
        value={formData.contractStartDate}
        onValueChange={(v) => updateField("contractStartDate", v)}
        data-test
      />
      <div className="space-y-1">
        <Label className="text-xs" htmlFor="select-salaryType">
          Salary Type
        </Label>
        <Select value={formData.salaryType} onValueChange={(v) => updateField("salaryType", v)}>
          <SelectTrigger id="select-salaryType" data-testid="select-salaryType">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="Monthly">Monthly</SelectItem>
            <SelectItem value="Daily">Daily</SelectItem>
            <SelectItem value="Per Bale">Per Bale</SelectItem>
            <SelectItem value="Per KG">Per KG</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <PersonField
        id="input-baseSalary"
        label="Base Salary"
        step="0.01"
        value={formData.baseSalary}
        onValueChange={(v) => updateField("baseSalary", v)}
        data-test
      />
      <PersonField
        id="input-transportAllowance"
        label="Transport Allowance (monthly)"
        step="0.01"
        value={formData.transportAllowance}
        onValueChange={(v) => updateField("transportAllowance", v)}
        data-test
      />
      <PersonField
        id="input-perBaleRate"
        label="Per Bale Rate"
        step="0.0001"
        value={formData.perBaleRate}
        onValueChange={(v) => updateField("perBaleRate", v)}
        data-test
      />
      <PersonField
        id="input-perKgRate"
        label="Per KG Rate"
        step="0.0001"
        value={formData.perKgRate}
        onValueChange={(v) => updateField("perKgRate", v)}
        data-test
      />
      <div className="space-y-1">
        <Label className="text-xs" htmlFor="select-payFrequency">
          Pay Frequency
        </Label>
        <Select value={formData.payFrequency} onValueChange={(v) => updateField("payFrequency", v)}>
          <SelectTrigger id="select-payFrequency" data-testid="select-payFrequency">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="Monthly">Monthly</SelectItem>
            <SelectItem value="Weekly">Weekly</SelectItem>
            <SelectItem value="Bi-Weekly">Bi-Weekly</SelectItem>
            <SelectItem value="Hourly">Hourly</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {formData.payFrequency === "Weekly" && (
        <PersonField
          id="input-weeklySalary"
          label="Weekly Salary"
          step="0.01"
          value={formData.weeklySalary}
          onValueChange={(v) => updateField("weeklySalary", v)}
          data-test
        />
      )}
      {formData.payFrequency === "Bi-Weekly" && (
        <PersonField
          id="input-biWeeklySalary"
          label="Bi-Weekly Salary"
          step="0.01"
          value={formData.biWeeklySalary}
          onValueChange={(v) => updateField("biWeeklySalary", v)}
          data-test
        />
      )}
      {formData.payFrequency === "Hourly" && (
        <PersonField
          id="input-hourlyRate"
          label="Hourly Rate"
          step="0.0001"
          value={formData.hourlyRate}
          onValueChange={(v) => updateField("hourlyRate", v)}
          data-test
        />
      )}
      <div className="space-y-1">
        <Label className="text-xs" htmlFor="select-paymentMethod">
          Payment Method
        </Label>
        <Select value={formData.paymentMethod} onValueChange={(v) => updateField("paymentMethod", v)}>
          <SelectTrigger id="select-paymentMethod" data-testid="select-paymentMethod">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="Cash">Cash</SelectItem>
            <SelectItem value="Bank">Bank</SelectItem>
            <SelectItem value="Transfer">Transfer</SelectItem>
          </SelectContent>
        </Select>
      </div>
    </PersonFormSection>
  );
}
