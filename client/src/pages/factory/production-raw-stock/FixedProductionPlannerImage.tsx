import type { CSSProperties, RefObject } from "react";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { translateFixedProductionPlanner } from "@/i18n/fixedProductionPlannerTranslations";
import {
  projectPlan,
  sumFixedProductionRows,
  type FixedProductionPlanRow,
  type FixedProductionPlanTotals,
} from "./fixedProductionPlannerCalculations";

interface PlannerImageColumn {
  id: string;
  header: string;
  value: (record: FixedProductionPlanTotals) => string;
}

interface PlannerImageProps {
  reportRef: RefObject<HTMLDivElement | null>;
  rows: FixedProductionPlanRow[];
  dateLabel: string;
  columns: PlannerImageColumn[];
  originHeader: string;
  coverageTons: number;
}

const columnsPerPanel = 8;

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
export function FixedProductionPlannerImage({
  reportRef,
  rows,
  dateLabel,
  columns,
  originHeader,
  coverageTons,
}: PlannerImageProps) {
  const { language } = useApplicationLanguage();
  const tr = (key: Parameters<typeof translateFixedProductionPlanner>[0]) =>
    translateFixedProductionPlanner(key, language);
  const projectedRows = rows.map((row) => projectPlan(row, coverageTons));
  const totals = sumFixedProductionRows(projectedRows);
  const panelCount = Math.max(1, Math.ceil(columns.length / columnsPerPanel));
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
        width: `${350 + 155 * Math.min(columns.length, columnsPerPanel)}px`,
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
      {Array.from({ length: panelCount }, (_, index) => {
        const group = columns.slice(index * columnsPerPanel, (index + 1) * columnsPerPanel);
        return (
          <table
            key={index}
            style={{ marginBottom: "16px", width: "100%", borderCollapse: "collapse", tableLayout: "fixed" }}
          >
            <colgroup>
              <col style={{ width: "270px" }} />
              {group.map((column) => (
                <col key={column.id} />
              ))}
            </colgroup>
            <thead>
              <tr>
                <th style={{ ...headerCell, textAlign: "left", backgroundColor: "#f7ded4", paddingLeft: "14px" }}>
                  {originHeader}
                </th>
                {group.map((column) => (
                  <th key={column.id} style={{ ...headerCell, backgroundColor: "#b5ddeb" }}>
                    {column.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {projectedRows.map((row) => (
                <tr key={row.id}>
                  <td style={{ ...numericCell, textAlign: "left", backgroundColor: "#fffafa", fontWeight: 700 }}>
                    {row.name}
                  </td>
                  {group.map((column) => (
                    <td key={column.id} style={{ ...numericCell, backgroundColor: "#cee0f1" }}>
                      {column.value(row)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td style={{ ...numericCell, backgroundColor: "#f7ded4", textAlign: "left", fontWeight: 800 }}>
                  {tr("planFor")}
                </td>
                {group.map((column) => (
                  <td key={column.id} style={{ ...numericCell, backgroundColor: "#cee0f1" }}>
                    {column.value(totals)}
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
