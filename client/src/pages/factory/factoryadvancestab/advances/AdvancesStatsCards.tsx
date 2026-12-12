// Extracted from ./AdvancesPanel.tsx
import { Banknote, Users } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";

export function AdvancesStatsCards({
  isLoading,
  stats,
}: {
  isLoading: boolean;
  stats: { totalGiven: number; totalOutstanding: number; outstandingCount: number; total: number };
}) {
  const fmt = useDisplayUsdFormatter();
  return (
    <div className="flex flex-wrap gap-3">
      {isLoading ? (
        <>
          <Skeleton className="h-10 w-40 rounded-lg" />
          <Skeleton className="h-10 w-44 rounded-lg" />
          <Skeleton className="h-10 w-32 rounded-lg" />
        </>
      ) : (
        <>
          <div className="flex items-center gap-2 rounded-lg border bg-muted/40 px-4 py-2 text-sm">
            <Banknote className="h-4 w-4 text-muted-foreground" />
            <span className="text-muted-foreground">Total Given</span>
            <span className="font-semibold font-mono" data-testid="text-advances-total-given">
              {fmt(stats.totalGiven)}
            </span>
          </div>
          <div className="flex items-center gap-2 rounded-lg border bg-muted/40 px-4 py-2 text-sm">
            <Banknote className="h-4 w-4 text-warning-soft-foreground" />
            <span className="text-muted-foreground">Outstanding</span>
            <span
              className="font-semibold font-mono text-warning-soft-foreground"
              data-testid="text-advances-outstanding"
            >
              {fmt(stats.totalOutstanding)}
            </span>
          </div>
          <div className="flex items-center gap-2 rounded-lg border bg-muted/40 px-4 py-2 text-sm">
            <Users className="h-4 w-4 text-muted-foreground" />
            <span className="text-muted-foreground">Active</span>
            <span className="font-semibold" data-testid="text-advances-active-count">
              {stats.outstandingCount}
            </span>
          </div>
        </>
      )}
    </div>
  );
}
