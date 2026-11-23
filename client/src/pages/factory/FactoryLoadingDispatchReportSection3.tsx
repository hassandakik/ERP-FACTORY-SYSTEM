// Extracted from ./FactoryLoadingDispatchReport.tsx
import { kg, qty, tripNumber } from "./useFactoryLoadingDispatchReportState";
import type { Report } from "@/pages/factory/useFactoryLoadingDispatchReportStateTypes";

export function FactoryLoadingDispatchReportSection3({
  report,
  formatDisplayDateTime,
}: {
  report: Report;
  formatDisplayDateTime: (date: Date | string) => string;
}) {
  return (
    <section className="dispatch-print-section space-y-2">
      <h2 className="text-sm font-bold">
        Verified bale manifest ({report.manifestAvailable ? qty(report.scans.length) : "not archived"})
      </h2>
      {report.manifestAvailable ? (
        <div className="dispatch-print-table overflow-x-auto rounded-lg border dark:border-slate-700">
          <table className="w-full min-w-[690px] text-left text-xs">
            <thead className="bg-slate-100 dark:bg-slate-800">
              <tr>
                {!report.trip && <th className="px-2 py-2">Trip</th>}
                <th className="px-2 py-2">Bale Reference</th>
                <th className="px-2 py-2">Article</th>
                <th className="px-2 py-2">Product</th>
                <th className="px-2 py-2 text-right">KG</th>
                <th className="px-2 py-2">Scanned by</th>
                <th className="px-2 py-2">Scanned at</th>
              </tr>
            </thead>
            <tbody>
              {report.scans.map((s, i) => (
                <tr key={s.scanId || String(i)} className="border-t dark:border-slate-700">
                  {!report.trip && <td className="px-2 py-1.5">{tripNumber(s.dispatchNumber || 0)}</td>}
                  <td className="px-2 py-1.5 font-mono">{s.baleReference}</td>
                  <td className="px-2 py-1.5">{s.articleCode}</td>
                  <td className="px-2 py-1.5">{s.productName}</td>
                  <td className="px-2 py-1.5 text-right font-mono">{kg(s.weightKg)}</td>
                  <td className="px-2 py-1.5">{s.scannedBy || "—"}</td>
                  <td className="px-2 py-1.5">{s.scannedAt ? formatDisplayDateTime(s.scannedAt) : "—"}</td>
                </tr>
              ))}
              {report.scans.length === 0 && (
                <tr>
                  <td colSpan={report.trip ? 6 : 7} className="p-4 text-center text-muted-foreground">
                    No active verified bale records
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="rounded-lg border p-3 text-xs">
          Exact historical scan records were not archived for this earlier closure. The article comparison above is the
          original signed snapshot.
        </p>
      )}
    </section>
  );
}
