import type { ReactNode } from "react";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

/** An on/off setting: its label names the switch, with a line of help underneath. */
export function SettingSwitchRow({
  id,
  label,
  children,
  className = "",
  ...control
}: {
  id: string;
  label: string;
  children: ReactNode;
  className?: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  "data-testid"?: string;
}) {
  return (
    <div className={`flex items-center justify-between gap-4 ${className}`}>
      <div>
        <Label htmlFor={id} className="text-sm font-medium">
          {label}
        </Label>
        <p className="text-xs text-muted-foreground mt-0.5">{children}</p>
      </div>
      <Switch id={id} {...control} />
    </div>
  );
}
