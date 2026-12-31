import { formatUsd } from "@/lib/moneyDisplay";
import { Badge } from "@/components/ui/badge";

export function badgePct(pct: number | null | undefined) {
  const value = pct ?? 0;
  return (
    <Badge
      variant="outline"
      className={
        value > 0
          ? "text-destructive-soft-foreground border-destructive-soft-border bg-destructive-soft"
          : "text-success-soft-foreground border-success-soft-border bg-success-soft"
      }
    >
      {value > 0 ? "+" : ""}
      {value.toFixed(2)}%
    </Badge>
  );
}

export function statusBadge(status: string) {
  const className =
    status === "CLOSED" || status === "COMPLETED"
      ? "text-warning-soft-foreground border-warning-soft-border bg-warning-soft"
      : "text-muted-foreground";
  return (
    <Badge variant="outline" className={className}>
      {status}
    </Badge>
  );
}

export function codeBadge(code: string) {
  const className =
    code === "CORRECT"
      ? "text-success-soft-foreground border-success-soft-border bg-success-soft"
      : code === "UNRESOLVED_FX" || code === "MANUAL_REVIEW_REQUIRED"
        ? "text-warning-soft-foreground border-warning-soft-border bg-warning-soft"
        : "text-destructive-soft-foreground border-destructive-soft-border bg-destructive-soft";
  return (
    <Badge key={code} variant="outline" className={`${className} text-[11px] me-1`}>
      {code}
    </Badge>
  );
}

/** A cost change in US dollars, with "+" in front of an increase. */
export function signedUsd(value: number, decimals = 2) {
  return `${value > 0 ? "+" : ""}${formatUsd(value, decimals)}`;
}
