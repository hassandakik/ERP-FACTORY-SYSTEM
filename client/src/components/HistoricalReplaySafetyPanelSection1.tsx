// Extracted from ./HistoricalReplaySafetyPanel.tsx

export function HistoricalReplaySafetyPanelSection1({ gateEntries }: { gateEntries: [string, number | boolean][] }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {gateEntries.map(([label, value]) => {
        const failed = typeof value === "boolean" ? value : value > 0;
        return (
          <div
            key={label}
            className={`flex items-center justify-between rounded-md border px-3 py-2 text-xs ${
              failed ? "border-amber-500/30 bg-amber-500/10" : "border-emerald-500/20 bg-emerald-500/5"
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
