// Extracted from ./TabTruckLocationPrintReport.tsx: the per-shop table of the printed truck/location report.
import type { TabTruckLocationModel } from "./TabTruckLocationModel";
import { shopOf } from "./truckLocationReport";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { gitMockupCatalog, gitMockupText } from "@/i18n/catalog/git-mockup";

type TruckRow = TabTruckLocationModel["withTruck"][number];

const cell: React.CSSProperties = {
  padding: "16px 14px",
  fontSize: "22px",
  overflow: "hidden",
  whiteSpace: "nowrap",
  borderBottom: "1px solid #cbd5e1",
  color: "#1e293b",
};

const hdrCols = [
  { label: "#", align: "center" as const },
  {
    get label() {
      return gitMockupText("git-mockup.container2");
    },
    align: "center" as const,
  },
  {
    get label() {
      return gitMockupText("git-mockup.supplier");
    },
    align: "center" as const,
  },
  {
    get label() {
      return gitMockupText("git-mockup.truck2");
    },
    align: "center" as const,
  },
  {
    get label() {
      return gitMockupText("git-mockup.location2");
    },
    align: "center" as const,
  },
  {
    get label() {
      return gitMockupText("git-mockup.agent");
    },
    align: "center" as const,
  },
  {
    get label() {
      return gitMockupText("git-mockup.transporter");
    },
    align: "center" as const,
  },
  {
    get label() {
      return gitMockupText("git-mockup.status");
    },
    align: "center" as const,
  },
];

function PrintShopHeaderRow({ shop, count }: { shop: string; count: number }) {
  const { tNode } = useModuleTranslation(gitMockupCatalog);
  return (
    <tr>
      <td
        colSpan={8}
        style={{
          padding: "14px 16px",
          backgroundColor: "#fef3c7",
          fontWeight: 800,
          color: "#78350f",
          fontSize: "22px",
          letterSpacing: "0.5px",
          textAlign: "center",
          textTransform: "uppercase",
          borderTop: "3px solid #f59e0b",
          borderBottom: "3px solid #f59e0b",
        }}
      >
        {shop}
        <span
          style={{
            fontWeight: 500,
            color: "#92400e",
            marginLeft: "14px",
            fontSize: "19px",
            textTransform: "none",
          }}
        >
          {tNode("git-mockup.containers2", { count: Number(count), count2: count })}
        </span>
      </td>
    </tr>
  );
}

function PrintTruckRow({ r, idx }: { r: TruckRow; idx: number }) {
  const rowBg = idx % 2 === 0 ? "#f1f5f9" : "#f8fafc";
  return (
    <tr style={{ backgroundColor: rowBg }}>
      <td style={{ ...cell, textAlign: "center", color: "#94a3b8", fontSize: "18px" }}>{idx}</td>
      <td
        style={{
          ...cell,
          textAlign: "center",
          fontFamily: "monospace",
          fontWeight: 700,
          color: "#1d4ed8",
        }}
      >
        {r.containerNumber}
      </td>
      <td style={{ ...cell, textAlign: "center", fontWeight: 500 }}>{r.supplierCode ?? "—"}</td>
      <td
        style={{
          ...cell,
          textAlign: "center",
          fontFamily: "monospace",
          fontWeight: 700,
          color: "#286cd9",
        }}
      >
        {r.numberPlate ?? "—"}
      </td>
      <td style={{ ...cell, textAlign: "center", fontWeight: 700, color: "#065f46" }}>{r.trackingLocation ?? "—"}</td>
      <td style={{ ...cell, textAlign: "center", fontWeight: 500 }}>{r.agent ?? "—"}</td>
      <td style={{ ...cell, textAlign: "center", color: "#92400e", fontWeight: 700 }}>{r.transporter ?? "—"}</td>
      <td style={{ ...cell, textAlign: "center" }}>
        <span
          style={{
            display: "inline-block",
            padding: "6px 10px",
            borderRadius: "5px",
            fontSize: "17px",
            fontWeight: 800,
            backgroundColor: "#dbeafe",
            color: "#1e40af",
            textTransform: "uppercase",
            letterSpacing: "0.6px",
          }}
        >
          {r.status}
        </span>
      </td>
    </tr>
  );
}

function PrintTableHead() {
  return (
    <thead>
      <tr style={{ backgroundColor: "#1e3a5f" }}>
        {hdrCols.map((h) => (
          <th
            key={h.label}
            style={{
              padding: "18px 14px",
              textAlign: h.align,
              color: "#ffffff",
              fontWeight: 700,
              fontSize: "20px",
              textTransform: "uppercase",
              letterSpacing: "0.8px",
            }}
          >
            {h.label}
          </th>
        ))}
      </tr>
    </thead>
  );
}

/** Trucks grouped by shop (natural, case-insensitive order), each group numbered from 1. */
export function TruckLocationPrintTable({ withTruck }: { withTruck: TruckRow[] }) {
  const allShops = [...new Set(withTruck.map(shopOf))].sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" })
  );
  return (
    <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed" }}>
      <colgroup>
        <col style={{ width: "52px" }} />
        <col style={{ width: "270px" }} />
        <col style={{ width: "230px" }} />
        <col style={{ width: "210px" }} />
        <col style={{ width: "240px" }} />
        <col style={{ width: "180px" }} />
        <col style={{ width: "230px" }} />
        <col style={{ width: "92px" }} />
      </colgroup>
      <PrintTableHead />
      <tbody>
        {allShops.flatMap((shop) => {
          const shopRows = withTruck.filter((r) => shopOf(r) === shop);
          return [
            <PrintShopHeaderRow key={`hd-shop-${shop}`} shop={shop} count={shopRows.length} />,
            ...shopRows.map((r, index) => <PrintTruckRow key={`hd-row-${r.id}`} r={r} idx={index + 1} />),
          ];
        })}
      </tbody>
    </table>
  );
}
