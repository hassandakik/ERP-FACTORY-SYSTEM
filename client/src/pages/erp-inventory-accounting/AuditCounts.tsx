import { CodeLabel } from "@/components/CodeLabel";

/** How many source documents the audit found, by result. */
export function AuditCounts({ summary }: { summary: Record<string, number | boolean> }) {
  return (
    <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3 lg:grid-cols-6">
      {Object.entries(summary)
        .filter(([key]) => key !== "truncated")
        .map(([key, value]) => (
          <div key={key}>
            <p className="text-xs text-muted-foreground">
              <CodeLabel code={key} />
            </p>
            <p className="text-lg font-semibold tabular-nums">{String(value)}</p>
          </div>
        ))}
    </div>
  );
}
