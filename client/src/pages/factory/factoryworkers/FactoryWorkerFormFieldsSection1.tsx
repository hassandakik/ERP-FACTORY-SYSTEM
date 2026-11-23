// Extracted from ./FactoryWorkerFormFields.tsx
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { useFactoryWorkersModel } from "./useFactoryWorkersModel";
import { PersonFormSection } from "../people/PersonFormDialog";

export interface FactoryWorkersModelProps {
  model: ReturnType<typeof useFactoryWorkersModel>;
}

export function FactoryWorkerFormFieldsSection1({
  formData,
  updateField,
}: {
  formData: FactoryWorkersModelProps["model"]["formData"];
  updateField: (field: string, value: string | number) => void;
}) {
  return (
    <PersonFormSection title="Employment">
      <div className="space-y-1">
        <Label className="text-xs">Position</Label>
        <Input
          value={formData.position}
          onChange={(e) => updateField("position", e.target.value)}
          data-testid="input-position"
        />
      </div>
      <div className="space-y-1">
        <Label className="text-xs">Department</Label>
        <Input
          value={formData.department}
          onChange={(e) => updateField("department", e.target.value)}
          data-testid="input-department"
        />
      </div>
      <div className="space-y-1">
        <Label className="text-xs">Date Joined</Label>
        <Input
          type="date"
          value={formData.dateJoined}
          onChange={(e) => updateField("dateJoined", e.target.value)}
          data-testid="input-dateJoined"
        />
      </div>
      <div className="space-y-1">
        <Label className="text-xs">Contract Start</Label>
        <Input
          type="date"
          value={formData.contractStartDate}
          onChange={(e) => updateField("contractStartDate", e.target.value)}
          data-testid="input-contractStartDate"
        />
      </div>
      <div className="space-y-1">
        <Label className="text-xs">Salary Type</Label>
        <Select value={formData.salaryType} onValueChange={(v) => updateField("salaryType", v)}>
          <SelectTrigger data-testid="select-salaryType">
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
        <Label className="text-xs">Base Salary</Label>
        <Input
          type="number"
          step="0.01"
          value={formData.baseSalary}
          onChange={(e) => updateField("baseSalary", e.target.value)}
          data-testid="input-baseSalary"
        />
      </div>
      <div className="space-y-1">
        <Label className="text-xs">Transport Allowance (monthly)</Label>
        <Input
          type="number"
          step="0.01"
          value={formData.transportAllowance}
          onChange={(e) => updateField("transportAllowance", e.target.value)}
          data-testid="input-transportAllowance"
        />
      </div>
      <div className="space-y-1">
        <Label className="text-xs">Per Bale Rate</Label>
        <Input
          type="number"
          step="0.0001"
          value={formData.perBaleRate}
          onChange={(e) => updateField("perBaleRate", e.target.value)}
          data-testid="input-perBaleRate"
        />
      </div>
      <div className="space-y-1">
        <Label className="text-xs">Per KG Rate</Label>
        <Input
          type="number"
          step="0.0001"
          value={formData.perKgRate}
          onChange={(e) => updateField("perKgRate", e.target.value)}
          data-testid="input-perKgRate"
        />
      </div>
      <div className="space-y-1">
        <Label className="text-xs">Pay Frequency</Label>
        <Select value={formData.payFrequency} onValueChange={(v) => updateField("payFrequency", v)}>
          <SelectTrigger data-testid="select-payFrequency">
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
          <Label className="text-xs">Weekly Salary</Label>
          <Input
            type="number"
            step="0.01"
            value={formData.weeklySalary}
            onChange={(e) => updateField("weeklySalary", e.target.value)}
            data-testid="input-weeklySalary"
          />
        </div>
      )}
      {formData.payFrequency === "Bi-Weekly" && (
        <div className="space-y-1">
          <Label className="text-xs">Bi-Weekly Salary</Label>
          <Input
            type="number"
            step="0.01"
            value={formData.biWeeklySalary}
            onChange={(e) => updateField("biWeeklySalary", e.target.value)}
            data-testid="input-biWeeklySalary"
          />
        </div>
      )}
      {formData.payFrequency === "Hourly" && (
        <div className="space-y-1">
          <Label className="text-xs">Hourly Rate</Label>
          <Input
            type="number"
            step="0.0001"
            value={formData.hourlyRate}
            onChange={(e) => updateField("hourlyRate", e.target.value)}
            data-testid="input-hourlyRate"
          />
        </div>
      )}
      <div className="space-y-1">
        <Label className="text-xs">Payment Method</Label>
        <Select value={formData.paymentMethod} onValueChange={(v) => updateField("paymentMethod", v)}>
          <SelectTrigger data-testid="select-paymentMethod">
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
