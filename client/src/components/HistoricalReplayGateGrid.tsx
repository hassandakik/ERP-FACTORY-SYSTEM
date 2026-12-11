// Extracted from ./HistoricalReplaySafetyPanel.tsx

export function HistoricalReplayGateGrid({ gateEntries }: { gateEntries: [string, number | boolean][] }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {gateEntries.map(([label, value]) => {
        const failed = typeof value === "boolean" ? value : value > 0;
        return (
          <div
            key={label}
            className={`flex items-center justify-between rounded-md border px-3 py-2 text-xs ${
              failed ? "border-warning-soft-border bg-warning-soft" : "border-success-soft-border bg-success-soft"
            }`}
          >
            <span>{label}</span>
            <strong>{typeof value === "boolean" ? (value ? "YES" : "NO") : value}</strong>
          </div>
        );
      })}
    </div>
  );
}
