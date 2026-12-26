// Extracted from ./POSCustomers.tsx to keep that module under the source-size cap.
import { SafeStyle } from "@/components/SafeStyle";
import { format } from "date-fns";
import { usePOSCustomersState } from "./usePOSCustomersState";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

export function POSCustomersSection({
  closingBalance,
  formatAmount,
  formatCashAmount,
  openingBalance,
  printRef,
  selectedCompany,
  sorted,
  statementCustomer,
  totalCr,
  totalDr,
}: Pick<
  ReturnType<typeof usePOSCustomersState>,
  | "closingBalance"
  | "formatAmount"
  | "formatCashAmount"
  | "openingBalance"
  | "printRef"
  | "selectedCompany"
  | "sorted"
  | "statementCustomer"
  | "totalCr"
  | "totalDr"
>) {
  const { t: mt } = useModuleTranslation(posCatalog);

  return (
    <div style={{ position: "fixed", top: "-9999px", left: "-9999px", visibility: "hidden", pointerEvents: "none" }}>
      <div
        ref={printRef}
        style={{
          fontFamily: "Arial, Helvetica, sans-serif",
          fontSize: "10pt",
          padding: "20px",
          backgroundColor: "white",
          color: "black",
        }}
      >
        <SafeStyle
          css={`
            @media print {
              body {
                font-family: Arial, Helvetica, sans-serif !important;
              }
              table {
                width: 100%;
                border-collapse: collapse;
              }
              th,
              td {
                border: 1px solid #ccc;
                padding: 4px 8px;
                font-size: 9pt;
              }
              th {
                background-color: #f0f0f0;
                font-weight: bold;
                text-align: left;
              }
              .text-right {
                text-align: right;
              }
            }
          `}
        />
        <div style={{ textAlign: "center", marginBottom: "12px" }}>
          <div style={{ fontSize: "14pt", fontWeight: "900" }}>{mt("pos.pOSCustomersSection.customerStatement")}</div>
          <div style={{ fontSize: "10pt", color: "#555" }}>{selectedCompany?.name}</div>
          <div style={{ fontSize: "9pt", color: "#777", marginTop: "2px" }}>
            {mt("pos.pOSCustomersSection.printed")}{" "}
            {new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}
          </div>
        </div>
        <div style={{ marginBottom: "10px", padding: "8px", border: "1px solid #ddd", borderRadius: "4px" }}>
          <strong>{statementCustomer?.legalName}</strong>
          {statementCustomer?.phone && (
            <span style={{ marginLeft: "12px", color: "#555" }}>{statementCustomer.phone}</span>
          )}
          <span style={{ float: "right" }}>
            {mt("pos.pOSCustomersSection.balance")} <strong>{formatCashAmount(statementCustomer?.balance || 0)}</strong>{" "}
            <strong>{statementCustomer?.balanceSide || mt("pos.dr")}</strong>
          </span>
        </div>
        <MobileCardsTable>
          <thead>
            <tr>
              <th>{mt("pos.pOSCustomersSection.date")}</th>
              <th>{mt("pos.pOSCustomersSection.description")}</th>
              <th className="text-end" style={{ textAlign: "right" }}>
                {mt("pos.pOSCustomersSection.debit")}
              </th>
              <th className="text-end" style={{ textAlign: "right" }}>
                {mt("pos.pOSCustomersSection.credit")}
              </th>
              <th className="text-end" style={{ textAlign: "right" }}>
                {mt("pos.pOSCustomersSection.balance2")}
              </th>
            </tr>
          </thead>
          <tbody>
            {openingBalance !== 0 && (
              <tr style={{ color: "#777" }}>
                <td>—</td>
                <td>
                  <em>{mt("pos.pOSCustomersSection.openingBalance")}</em>
                </td>
                <td></td>
                <td></td>
                <td style={{ textAlign: "right" }}>{formatAmount(Math.abs(openingBalance))}</td>
              </tr>
            )}
            {(() => {
              let r = openingBalance;
              return sorted.map((t, i) => {
                const dr = parseFloat(t.debitAmount || "0");
                const cr = parseFloat(t.creditAmount || "0");
                r = r + dr - cr;
                return (
                  <tr key={i}>
                    <td>{t.voucherDate ? format(new Date(t.voucherDate), "yyyy-MM-dd") : "—"}</td>
                    <td>{t.narration || t.voucherDescription || t.voucherType || "—"}</td>
                    <td style={{ textAlign: "right" }}>{dr > 0 ? formatAmount(dr) : ""}</td>
                    <td style={{ textAlign: "right" }}>{cr > 0 ? formatAmount(cr) : ""}</td>
                    <td style={{ textAlign: "right" }}>
                      {formatAmount(Math.abs(r))} {r >= 0 ? mt("pos.dr") : mt("pos.cr")}
                    </td>
                  </tr>
                );
              });
            })()}
          </tbody>
          <tfoot>
            <tr style={{ fontWeight: "bold", borderTop: "2px solid #333" }}>
              <td colSpan={2}>{mt("pos.pOSCustomersSection.total")}</td>
              <td style={{ textAlign: "right" }}>{formatAmount(totalDr)}</td>
              <td style={{ textAlign: "right" }}>{formatAmount(totalCr)}</td>
              <td style={{ textAlign: "right" }}>
                {formatAmount(Math.abs(closingBalance))} {statementCustomer?.balanceSide || mt("pos.dr")}
              </td>
            </tr>
          </tfoot>
        </MobileCardsTable>
      </div>
    </div>
  );
}
