// Extracted from ./FactoryLoadingDispatchReport.tsx
import { kg, qty } from "./useFactoryLoadingDispatchReportState";
import type { Report } from "@/pages/factory/useFactoryLoadingDispatchReportStateTypes";

export function FactoryLoadingDispatchArticleComparison({ report }: { report: Report }) {
  return (
    <section className="dispatch-print-section space-y-2">
      <h2 className="text-sm font-bold">Article comparison</h2>
      <div className="dispatch-print-table overflow-x-auto rounded-lg border dark:border-slate-700">
        <table className="w-full min-w-[750px] text-left text-xs">
          <thead className="bg-slate-100 dark:bg-slate-800">
            <tr>
              <th className="px-2 py-2">Article / Product</th>
              <th className="px-2 py-2 text-right">Expected</th>
              <th className="px-2 py-2 text-right">Verified</th>
              <th className="px-2 py-2 text-right">Missing</th>
              <th className="px-2 py-2 text-right">Extra</th>
              <th className="px-2 py-2 text-right">KG</th>
              <th className="px-2 py-2">Result</th>
            </tr>
          </thead>
          <tbody>
            {report.comparison.articles.map((a) => (
              <tr key={a.articleCode} className="border-t dark:border-slate-700">
                <td className="px-2 py-2">
                  <p className="font-mono font-semibold">{a.articleCode}</p>
                  <p className="text-muted-foreground">{a.productName}</p>
                </td>
                <td className="px-2 py-2 text-right font-mono">{qty(a.expectedQty)}</td>
                <td className="px-2 py-2 text-right font-mono">{qty(a.scannedQty)}</td>
                <td className="px-2 py-2 text-right font-mono">{qty(a.missingQty)}</td>
                <td className="px-2 py-2 text-right font-mono">{qty(a.extraQty)}</td>
                <td className="px-2 py-2 text-right font-mono">{kg(a.scannedWeightKg)}</td>
                <td className="px-2 py-2">{a.status}</td>
              </tr>
            ))}
            {report.comparison.articles.length === 0 && (
              <tr>
                <td colSpan={7} className="p-4 text-center text-muted-foreground">
                  No articles recorded
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
