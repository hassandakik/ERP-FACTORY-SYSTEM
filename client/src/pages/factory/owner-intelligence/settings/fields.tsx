import type { ReactNode } from "react";
import type { IntelligenceConfig } from "@shared/factoryIntelligence/config";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { PickerOption } from "../OptionPicker";

export interface SettingChoices {
  accounts: PickerOption[];
  departments: PickerOption[];
  destinations: PickerOption[];
  companies: { id: number; name: string }[];
}

export interface SectionProps {
  config: IntelligenceConfig;
  choices: SettingChoices;
  /** Only an owner may let administrators open the owner dashboard. */
  isOwner: boolean;
  onChange: <Section extends keyof IntelligenceConfig>(
    section: Section,
    change: Partial<IntelligenceConfig[Section]>
  ) => void;
}

export function Fields({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <div>
        <h3 className="text-sm font-medium">{title}</h3>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      <div className="grid items-start gap-3 sm:grid-cols-2">{children}</div>
    </section>
  );
}

type ChoiceProps<Value extends string> = {
  label: string;
  value: Value;
  options: Record<Value, string>;
  onChange: (value: Value) => void;
  hint?: string;
};

export function ChoiceField<Value extends string>({ label, value, options, onChange, hint }: ChoiceProps<Value>) {
  return (
    <div className="space-y-1">
      <Label className="text-sm">{label}</Label>
      <Select value={value} onValueChange={(next) => onChange(next as Value)}>
        <SelectTrigger className="h-9" aria-label={label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {(Object.keys(options) as Value[]).map((option) => (
            <SelectItem key={option} value={option}>
              {options[option]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

type SwitchProps = {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  hint?: string;
  disabled?: boolean;
};

export function SwitchField({ label, checked, onChange, hint, disabled }: SwitchProps) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-md border p-3 sm:col-span-2">
      <div className="min-w-0">
        <p className="text-sm font-medium">{label}</p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      <Switch checked={checked} onCheckedChange={onChange} disabled={disabled} aria-label={label} />
    </div>
  );
}
