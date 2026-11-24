// Extracted from ./ProductionSummary.tsx
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatNumber } from "@/lib/formatNumber";

export function ProductionSummaryWeekMonth({
  weekCount,
  weekWeight,
  monthCount,
  monthWeight,
}: {
  weekCount: number;
  weekWeight: number;
  monthCount: number;
  monthWeight: number;
}) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">This Week</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-6 flex-wrap" data-testid="section-week-production">
            <div>
              <p className="text-sm text-muted-foreground">Bales</p>
              <p className="text-xl font-bold font-mono" data-testid="text-week-bales">
                {formatNumber(weekCount)}
              </p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Weight</p>
              <p className="text-xl font-bold font-mono" data-testid="text-week-weight">
                {formatNumber(weekWeight)} kg
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">This Month</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-6 flex-wrap" data-testid="section-month-production">
            <div>
              <p className="text-sm text-muted-foreground">Bales</p>
              <p className="text-xl font-bold font-mono" data-testid="text-month-bales">
                {formatNumber(monthCount)}
              </p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Weight</p>
              <p className="text-xl font-bold font-mono" data-testid="text-month-weight">
                {formatNumber(monthWeight)} kg
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
