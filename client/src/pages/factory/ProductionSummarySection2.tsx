// Extracted from ./ProductionSummary.tsx
import { Calendar } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatNumber } from "@/lib/formatNumber";

export function ProductionSummarySection2({ todayCount, todayWeight }: { todayCount: number; todayWeight: number }) {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2 flex-wrap">
          <Calendar className="h-4 w-4 text-muted-foreground" />
          <CardTitle className="text-base">Today's Production</CardTitle>
        </div>
      </CardHeader>
      <CardContent>
        {todayCount > 0 ? (
          <div className="flex items-center gap-6 flex-wrap" data-testid="section-today-production">
            <div>
              <p className="text-sm text-muted-foreground">Bales</p>
              <p className="text-xl font-bold font-mono" data-testid="text-today-bales">
                {formatNumber(todayCount)}
              </p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Weight</p>
              <p className="text-xl font-bold font-mono" data-testid="text-today-weight">
                {formatNumber(todayWeight)} kg
              </p>
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground" data-testid="text-no-production-today">
            No production today
          </p>
        )}
      </CardContent>
    </Card>
  );
}
