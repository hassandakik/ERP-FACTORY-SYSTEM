import type { ReactNode } from "react";
import { Checkbox } from "@/components/ui/checkbox";

/** A checkbox named by the text beside it; clicking the text toggles it too. */
export function CheckboxRow({
  children,
  heading = false,
  ...box
}: {
  children: ReactNode;
  heading?: boolean;
  checked: boolean;
  onCheckedChange: (checked: boolean | "indeterminate") => void;
  "data-testid": string;
}) {
  const text = heading ? "text-xs font-semibold uppercase tracking-wide text-muted-foreground" : "text-sm";
  return (
    <label className="flex cursor-pointer items-center gap-2">
      <Checkbox {...box} />
      <span className={text}>{children}</span>
    </label>
  );
}
