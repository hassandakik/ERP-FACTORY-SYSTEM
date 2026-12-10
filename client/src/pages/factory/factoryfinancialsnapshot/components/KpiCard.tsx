/**
 * KpiCard — Factory financial snapshot tile, on the shared StatCard.
 */
import type { LucideIcon } from "lucide-react";
import { StatCard, statToneFromColor, statValueToneFor } from "@/components/StatCard";

export function KpiCard({
  icon,
  title,
  value,
  sub,
  color = "default",
  loading = false,
}: {
  icon: LucideIcon;
  title: string;
  value: string;
  sub?: string;
  color?: "default" | "green" | "amber" | "red" | "blue" | "purple";
  loading?: boolean;
}) {
  const iconColors: Record<string, string> = {
    default: "text-muted-foreground",
    green: "text-success-soft-foreground",
    amber: "text-warning-soft-foreground",
    red: "text-destructive-soft-foreground",
    blue: "text-blue-500",
    purple: "text-purple-500",
  };
  const valueColors: Record<string, string> = {
    default: "text-foreground",
    green: "text-success-soft-foreground",
    amber: "text-warning-soft-foreground",
    red: "text-destructive-soft-foreground",
    blue: "text-blue-600 dark:text-blue-400",
    purple: "text-purple-600 dark:text-purple-400",
  };

  if (loading) {
    return (
      <Card>
        <CardContent className="p-4">
          <div className="flex items-start gap-3">
            <Skeleton className="h-9 w-9 rounded-md shrink-0" />
            <div className="flex-1 min-w-0 space-y-2">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-6 w-32" />
              <Skeleton className="h-3 w-16" />
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <StatCard
      compact
      title={title}
      value={<span data-testid={`value-${slug}`}>{value}</span>}
      hint={sub}
      icon={icon}
      tone={tone}
      valueTone={statValueToneFor(tone)}
      loading={loading}
      data-testid={`kpi-card-${slug}`}
    />
  );
}
