import { forwardRef } from "react";
import type { WorkerRow } from "../types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog, factoryStaffText } from "@/i18n/catalog/factory-staff";

export interface AttendanceReportCounts {
  total: number;
  present: number;
  absent: number;
  other: number;
}

interface AttendanceReportImageProps {
  selectedDate: string;
  counts: AttendanceReportCounts;
  attendancePct: number;
  reportAbsentWorkers: WorkerRow[];
  notesMap: Record<number, string>;
}

/**
 * The off-screen attendance report that html2canvas renders into the WhatsApp
 * image: date, KPI strip and the absent-worker table.
 */
export const AttendanceReportImage = forwardRef<HTMLDivElement, AttendanceReportImageProps>(
  function AttendanceReportImage({ selectedDate, counts, attendancePct, reportAbsentWorkers, notesMap }, ref) {
    const { t, tNode } = useModuleTranslation(factoryStaffCatalog);
    return (
      <div
        ref={ref}
        aria-hidden="true"
        style={{
          position: "fixed",
          left: "-12000px",
          top: 0,
          width: "1080px",
          background: "#111315",
          color: "#f4f4f5",
          padding: "28px",
          fontFamily: "Arial, sans-serif",
        }}
      >
        <div style={{ marginBottom: "18px", display: "flex", justifyContent: "space-between", alignItems: "end" }}>
          <div>
            <div style={{ fontSize: "26px", fontWeight: 700 }}>{t("factory-staff.attendanceReport")}</div>
            <div style={{ marginTop: "5px", color: "#a1a1aa", fontSize: "15px" }}>{selectedDate}</div>
          </div>
          <div style={{ color: "#a1a1aa", fontSize: "14px" }}>
            {tNode("factory-staff.totalWorkers", { total: counts.total })}
          </div>
        </div>

        <TotalSection counts={counts} />

        <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed", fontSize: "18px" }}>
          <CodeSection />
          <tbody>
            {reportAbsentWorkers.length === 0 ? (
              <tr>
                <td
                  colSpan={4}
                  style={{ padding: "30px 14px", textAlign: "center", color: "#a1a1aa", border: "1px solid #3f444b" }}
                >
                  {t("factory-staff.noAbsentWorkers")}
                </td>
              </tr>
            ) : (
              reportAbsentWorkers.map((worker, index) => (
                <tr
                  key={`attendance-report-${worker.id}`}
                  style={{ background: index % 2 === 0 ? "#111315" : "#181a1e" }}
                >
                  <td style={{ padding: "15px 14px", border: "1px solid #34383e", color: "#d4d4d8" }}>
                    {worker.employeeCode || "—"}
                  </td>
                  <td style={{ padding: "15px 14px", border: "1px solid #34383e" }}>
                    <div dir="auto" style={{ fontWeight: 600 }}>
                      {worker.fullName}
                    </div>
                    <div style={{ marginTop: "4px", color: "#8b9098", fontSize: "13px" }}>
                      {worker.position || worker.department || "—"}
                    </div>
                  </td>
                  <td
                    style={{
                      padding: "15px 14px",
                      textAlign: "center",
                      border: "1px solid #34383e",
                      color: "#f87171",
                      fontWeight: 700,
                    }}
                  >
                    {t("factory-staff.absent")}
                  </td>
                  <td style={{ padding: "15px 14px", border: "1px solid #34383e", color: "#d4d4d8" }}>
                    {notesMap[worker.id] || "—"}
                  </td>
                </tr>
              ))
            )}
            <tr style={{ background: "#292c31" }}>
              <td colSpan={2} style={{ padding: "18px 14px", border: "1px solid #3f444b", fontWeight: 700 }}>
                {t("factory-staff.dailyTotal")}
              </td>
              <td
                style={{
                  padding: "14px",
                  textAlign: "center",
                  border: "1px solid #3f444b",
                  color: "#f87171",
                  fontWeight: 800,
                }}
              >
                {tNode("factory-staff.absent2", { absent: counts.absent })}
              </td>
              <td style={{ padding: "14px", textAlign: "center", border: "1px solid #3f444b", fontWeight: 800 }}>
                {tNode("factory-staff.present2", { attendancePct })}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    );
  }
);

function CodeSection() {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <thead>
      <tr style={{ background: "#292c31", color: "#f4f4f5" }}>
        <th style={{ width: "160px", padding: "16px 14px", textAlign: "left", border: "1px solid #3f444b" }}>
          {t("factory-staff.code")}
        </th>
        <th style={{ padding: "16px 14px", textAlign: "left", border: "1px solid #3f444b" }}>
          {t("factory-staff.worker")}
        </th>
        <th style={{ width: "150px", padding: "16px 14px", textAlign: "center", border: "1px solid #3f444b" }}>
          {t("factory-staff.status")}
        </th>
        <th style={{ width: "300px", padding: "16px 14px", textAlign: "left", border: "1px solid #3f444b" }}>
          {t("factory-staff.notes")}
        </th>
      </tr>
    </thead>
  );
}

function TotalSection({ counts }: { counts: AttendanceReportCounts }) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <div
      data-testid="attendance-report-kpis"
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
        gap: "12px",
        marginBottom: "18px",
      }}
    >
      {[
        totalEntry({ t, counts }),
        {
          key: "present",
          label: t("factory-staff.present"),
          value: counts.present,
          border: "#14532d",
          valueColor: "#34d399",
        },
        {
          key: "absent",
          label: t("factory-staff.absent"),
          value: counts.absent,
          border: "#7f1d1d",
          valueColor: "#f87171",
        },
        {
          key: "other",
          label: t("factory-staff.other"),
          value: counts.other,
          border: "#78350f",
          valueColor: "#fbbf24",
        },
      ].map((kpi) => (
        <div
          key={kpi.key}
          data-testid={`attendance-report-kpi-${kpi.key}`}
          style={{
            minWidth: 0,
            border: `1px solid ${kpi.border}`,
            borderRadius: "12px",
            background: "#181a1e",
            padding: "15px 17px",
          }}
        >
          <div
            style={{
              color: "#a1a1aa",
              fontSize: "13px",
              fontWeight: 700,
              letterSpacing: "0.04em",
              textTransform: "uppercase",
            }}
          >
            {kpi.label}
          </div>
          <div
            style={{
              marginTop: "6px",
              color: kpi.valueColor,
              fontSize: "30px",
              lineHeight: 1,
              fontWeight: 800,
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {kpi.value}
          </div>
        </div>
      ))}
    </div>
  );
}

function totalEntry({ t, counts }: { t: typeof factoryStaffText; counts: AttendanceReportCounts }) {
  return {
    key: "total",
    label: t("factory-staff.total"),
    value: counts.total,
    border: "#34383e",
    valueColor: "#f4f4f5",
  };
}
