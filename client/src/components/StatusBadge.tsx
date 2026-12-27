import { Badge } from "@/components/ui/badge";
import { CodeLabel } from "@/components/CodeLabel";
import { cn } from "@/lib/utils";
import { STATUS_MAP, type StatusKind } from "./statusKinds";

export type { StatusKind };

export interface StatusBadgeProps {
  status: StatusKind | string;
  label?: string;
  showIcon?: boolean;
  className?: string;
  "data-testid"?: string;
}

/**
 * StatusBadge — canonical pill for entity status across the app. Maps domain
 * statuses to consistent colors and optional icons.
 */
export function StatusBadge({ status, label, showIcon = true, className, "data-testid": testId }: StatusBadgeProps) {
  const key = String(status).toLowerCase().replace(/[\s-]/g, "_") as StatusKind;
  const meta = STATUS_MAP[key] ?? { icon: undefined, variant: "muted" as const };
  const Icon = meta.icon;
  const text = label ?? <CodeLabel code={String(status)} />;
  return (
    <Badge variant={meta.variant} className={cn("gap-1", className)} data-testid={testId ?? `badge-status-${key}`}>
      {showIcon && Icon && (
        <Icon
          className={cn(
            "h-3 w-3",
            (key === "in_progress" || key === "running") && "animate-spin motion-reduce:animate-none"
          )}
          aria-hidden="true"
        />
      )}
      {text}
    </Badge>
  );
}
