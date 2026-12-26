// Extracted from ./TabTruckLocation.tsx
import type { TabTruckLocationModel } from "./TabTruckLocationModel";
import { TruckLocationPrintTable } from "./TabTruckLocationPrintTable";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { gitMockupCatalog } from "@/i18n/catalog/git-mockup";

function PrintReportHeader({ count }: { count: number }) {
  const { t, tNode } = useModuleTranslation(gitMockupCatalog);
  return (
    <div
      style={{
        textAlign: "center",
        marginBottom: "32px",
        paddingBottom: "24px",
        borderBottom: "5px solid #f59e0b",
      }}
    >
      <div style={{ fontSize: "52px", fontWeight: 900, color: "#0f172a", letterSpacing: "-0.5px", lineHeight: 1.15 }}>
        {t("git-mockup.dakzoSystems")}
      </div>
      <div
        style={{
          fontSize: "26px",
          fontWeight: 700,
          color: "#b45309",
          marginTop: "10px",
          letterSpacing: "1.2px",
          textTransform: "uppercase",
        }}
      >
        {t("git-mockup.truckLocationStatusLive")}
      </div>
      <div style={{ fontSize: "22px", color: "#475569", marginTop: "12px", fontWeight: 500 }}>
        {new Date().toLocaleDateString("en-GB", {
          weekday: "long",
          day: "2-digit",
          month: "long",
          year: "numeric",
        })}
        {" · "}
        {new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false })}
      </div>
      <div
        style={{
          display: "inline-block",
          marginTop: "16px",
          padding: "10px 28px",
          backgroundColor: "#fef3c7",
          border: "2px solid #f59e0b",
          borderRadius: "28px",
          fontSize: "22px",
          fontWeight: 800,
          color: "#78350f",
        }}
      >
        {tNode("git-mockup.containersOnTheRoad", { count: Number(count), count2: count })}
      </div>
    </div>
  );
}

export function TabTruckLocationPrintReport({ m }: { m: TabTruckLocationModel }) {
  const { t } = useModuleTranslation(gitMockupCatalog);
  return (
    <div
      ref={m.printRef}
      style={{
        position: "absolute",
        left: "-9999px",
        top: 0,
        backgroundColor: "#f8fafc",
        color: "#1e293b",
        fontFamily: "'Segoe UI', system-ui, -apple-system, sans-serif",
        fontSize: "22px",
        width: "1600px",
        padding: "44px 48px 36px",
        boxSizing: "border-box",
      }}
      aria-hidden="true"
    >
      <PrintReportHeader count={m.withTruck.length} />

      <TruckLocationPrintTable withTruck={m.withTruck} />

      <div
        style={{
          marginTop: "28px",
          paddingTop: "18px",
          borderTop: "1px solid #cbd5e1",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <div style={{ fontSize: "16px", color: "#64748b" }}>{t("git-mockup.dakzoSystemsErpSystem")}</div>
        <div style={{ fontSize: "16px", color: "#64748b" }}>
          {new Date().toISOString().replace("T", " ").substring(0, 16)} UTC
        </div>
      </div>
    </div>
  );
}
