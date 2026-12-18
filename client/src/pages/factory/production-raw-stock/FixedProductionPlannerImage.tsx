import type { CSSProperties, RefObject } from "react";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { translateFixedProductionPlanner } from "@/i18n/fixedProductionPlannerTranslations";
import { allocationForTons } from "./fixedProductionPlannerCalculations";
import type {
  FixedProductionPlanRow,
  FixedProductionPlanTotals,
} from "./fixedProductionPlannerCalculations";
import { formatNumber } from "@/lib/format/numbers";

interface PlannerImageProps {
  reportRef: RefObject<HTMLDivElement | null>;
  rows: FixedProductionPlanRow[];
  totals: FixedProductionPlanTotals;
  dateLabel: string;
  tons?: number[];
}

const border = "1px solid #3d4349";
const numericCell: CSSProperties = {
  border,
  textAlign: "right",
  padding: "11px 14px",
  fontSize: "18px",
  fontWeight: 600,
  fontVariantNumeric: "tabular-nums",
  color: "#17202c",
};
const headerCell: CSSProperties = {
  ...numericCell,
  fontWeight: 800,
  fontSize: "15px",
  textAlign: "center",
  height: "72px",
};
const fmtQty = (n: number) => formatNumber(n, { maximumFractionDigits: 3 });
export function FixedProductionPlannerImage({ reportRef, rows, totals, dateLabel, tons = [15, 17.5, 20] }: PlannerImageProps) {
  const { language } = useApplicationLanguage();
  const tr = (key: Parameters<typeof translateFixedProductionPlanner>[0]) => translateFixedProductionPlanner(key, language);
  return (
    // Must remain rendered, not display:none, so html2canvas can capture it.
    <div
      ref={reportRef}
      data-testid="fixed-production-planner-report-image"
      aria-hidden="true"
      style={{
        position: "fixed",
        left: "-15000px",
        top: "0px",
        zIndex: -1,
        pointerEvents: "none",
        width: `${350 + 155 * Math.min(tons.length, 8)}px`,
        backgroundColor: "#ffffff",
        color: "#17202c",
        padding: "24px",
        fontFamily: "Arial, Helvetica, sans-serif",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: "18px" }}>
        <div style={{ fontWeight: 800, fontSize: "25px" }}>{tr("reportTitle")}</div>
        <div style={{ color: "#505b66", fontSize: "16px", fontWeight: 600 }}>{dateLabel}</div>
      </div>
      {Array.from({ length: Math.ceil(tons.length / 8) }, (_, index) => {
        const group = tons.slice(index * 8, index * 8 + 8);
        return (
          <table key={index} style={{ marginBottom: "16px", width: "100%", borderCollapse: "collapse", tableLayout: "fixed" }}>
            <colgroup>
              <col style={{ width: "270px" }} />
              {group.map((value) => <col key={value} />)}
            </colgroup>
            <thead>
              <tr>
                <th style={{ ...headerCell, textAlign: "left", backgroundColor: "#f7ded4", paddingLeft: "14px" }}>{tr("reportOrigin")}</th>
                {group.map((value) => (
                  <th key={value} style={{ ...headerCell, backgroundColor: "#b5ddeb" }}>
                    {translateFixedProductionPlanner("tonColumn", language, { tons: value })}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td style={{ ...numericCell, textAlign: "left", backgroundColor: "#fffafa", fontWeight: 700 }}>{row.name}</td>
                  {group.map((value) => (
                    <td key={value} style={{ ...numericCell, backgroundColor: "#cee0f1" }}>
                      {fmtQty(allocationForTons(row.allocation20, value))}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td style={{ ...numericCell, backgroundColor: "#f7ded4", textAlign: "left", fontWeight: 800 }}>{tr("planFor")}</td>
                {group.map((value) => (
                  <td key={value} style={{ ...numericCell, backgroundColor: "#cee0f1" }}>
                    {fmtQty(allocationForTons(totals.allocation20, value))}
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        );
      })}
    </div>
  );
}
