// Extracted from ./FactoryWorkerFormFields.tsx
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { useFactoryWorkersModel } from "./useFactoryWorkersModel";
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
      <div className="space-y-1">
        <Label className="text-xs" htmlFor="input-position">
          Position
        </Label>
        <Input
          id="input-position"
          value={formData.position}
          onChange={(e) => updateField("position", e.target.value)}
          data-testid="input-position"
        />
      </div>
      <div className="space-y-1">
        <Label className="text-xs" htmlFor="input-department">
          Department
        </Label>
        <Input
          id="input-department"
          value={formData.department}
          onChange={(e) => updateField("department", e.target.value)}
          data-testid="input-department"
        />
      </div>
      <div className="space-y-1">
        <Label className="text-xs" htmlFor="input-dateJoined">
          Date Joined
        </Label>
        <Input
          id="input-dateJoined"
          type="date"
          value={formData.dateJoined}
          onChange={(e) => updateField("dateJoined", e.target.value)}
          data-testid="input-dateJoined"
        />
      </div>
      <div className="space-y-1">
        <Label className="text-xs" htmlFor="input-contractStartDate">
          Contract Start
        </Label>
        <Input
          id="input-contractStartDate"
          type="date"
          value={formData.contractStartDate}
          onChange={(e) => updateField("contractStartDate", e.target.value)}
          data-testid="input-contractStartDate"
        />
      </div>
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
      <div className="space-y-1">
        <Label className="text-xs" htmlFor="input-baseSalary">
          Base Salary
        </Label>
        <NumericInput
          id="input-baseSalary"
          step="0.01"
          value={formData.baseSalary}
          onChange={(e) => updateField("baseSalary", e.target.value)}
          data-testid="input-baseSalary"
        />
      </div>
      <div className="space-y-1">
        <Label className="text-xs" htmlFor="input-transportAllowance">
          Transport Allowance (monthly)
        </Label>
        <NumericInput
          id="input-transportAllowance"
          step="0.01"
          value={formData.transportAllowance}
          onChange={(e) => updateField("transportAllowance", e.target.value)}
          data-testid="input-transportAllowance"
        />
      </div>
      <div className="space-y-1">
        <Label className="text-xs" htmlFor="input-perBaleRate">
          Per Bale Rate
        </Label>
        <NumericInput
          id="input-perBaleRate"
          step="0.0001"
          value={formData.perBaleRate}
          onChange={(e) => updateField("perBaleRate", e.target.value)}
          data-testid="input-perBaleRate"
        />
      </div>
      <div className="space-y-1">
        <Label className="text-xs" htmlFor="input-perKgRate">
          Per KG Rate
        </Label>
        <NumericInput
          id="input-perKgRate"
          step="0.0001"
          value={formData.perKgRate}
          onChange={(e) => updateField("perKgRate", e.target.value)}
          data-testid="input-perKgRate"
        />
      </div>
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
        <div className="space-y-1">
          <Label className="text-xs" htmlFor="input-weeklySalary">
            Weekly Salary
          </Label>
          <NumericInput
            id="input-weeklySalary"
            step="0.01"
            value={formData.weeklySalary}
            onChange={(e) => updateField("weeklySalary", e.target.value)}
            data-testid="input-weeklySalary"
          />
        </div>
      )}
      {formData.payFrequency === "Bi-Weekly" && (
        <div className="space-y-1">
          <Label className="text-xs" htmlFor="input-biWeeklySalary">
            Bi-Weekly Salary
          </Label>
          <NumericInput
            id="input-biWeeklySalary"
            step="0.01"
            value={formData.biWeeklySalary}
            onChange={(e) => updateField("biWeeklySalary", e.target.value)}
            data-testid="input-biWeeklySalary"
          />
        </div>
      )}
      {formData.payFrequency === "Hourly" && (
        <div className="space-y-1">
          <Label className="text-xs" htmlFor="input-hourlyRate">
            Hourly Rate
          </Label>
          <NumericInput
            id="input-hourlyRate"
            step="0.0001"
            value={formData.hourlyRate}
            onChange={(e) => updateField("hourlyRate", e.target.value)}
            data-testid="input-hourlyRate"
          />
        </div>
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
