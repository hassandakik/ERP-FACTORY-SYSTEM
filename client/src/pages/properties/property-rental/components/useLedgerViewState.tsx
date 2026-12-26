// Extracted from ./LedgerView.tsx to keep that module under the source-size cap.
import { useSaveAction } from "@/hooks/use-save-action";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { downloadFromUrl, exportFileName } from "@/lib/exportFile";
import { formatDatePattern } from "@/lib/format/dates";
import { buildPayRows, printHistoricalEvidence, printLedgerRows } from "./rentalStatementPrintRows";
import { escapeHtml } from "@shared/escapeHtml";
import type { FormerRentalStatement } from "@shared/formerRentalStatement";
import type { Contract, LedgerRow, Payment } from "../types";
import { fmtMoneyCurrency } from "../utils";
import { useApiBase } from "../shared";
import { useMobileCardTable } from "@/components/ui/mobile-card-table";
import type { AuthMe } from "@shared/apiTypes";
import { POPUP_BLOCKED_TOAST } from "@/lib/popupBlockedToast";
import { printDocument } from "@/lib/printDocument";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog, propertyRentalText } from "@/i18n/catalog/property-rental";
import { saveErrorToast } from "@/lib/saveErrorToast";

/** What reversing the accrual did. */
const accrualReversedMessage = () => ({
  title: propertyRentalText("property-rental.accrualReversed"),
  description: propertyRentalText("property-rental.reversalJournalPostedMonth"),
});

export function useLedgerViewState({
  ledger,
  postedPayments,
  scheduledPayments,
  guaranteePayments,
  contract,
  unitId,
  onNoteUpdated,
  readOnly: requestedReadOnly,
  formerStatement,
}: {
  ledger: LedgerRow[];
  postedPayments: Payment[];
  scheduledPayments: Payment[];
  guaranteePayments: Payment[];
  contract: Contract;
  unitId: number;
  onNoteUpdated?: () => void;
  readOnly?: boolean;
  formerStatement?: FormerRentalStatement;
}) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  const apiBase = useApiBase();
  const readOnly = requestedReadOnly || !!formerStatement;
  // ERP phones: the month ledger and payment lists render as cards inside the unit dialog.
  const ledgerCards = useMobileCardTable();
  const paymentCards = useMobileCardTable();
  const scheduledCards = useMobileCardTable();
  const { toast } = useToast();
  const [exportingExcel, setExportingExcel] = useState(false);
  const [draftNote, setDraftNote] = useState(contract.statementNote ?? "");
  const noteChanged = draftNote !== (contract.statementNote ?? "");

  const { data: me } = useQuery<AuthMe>({ queryKey: [API.auth.me.path], staleTime: 30 * 60 * 1000 });
  const isAdmin = hasRolePermission(me?.role, "system.admin");

  const saveNote = useMutation({
    mutationFn: async () => {
      if (formerStatement) throw new Error(propertyRentalText("property-rental.historicalStatementsAreRead"));
      return apiRequest("PATCH", `${apiBase}/contracts/${contract.id}/statement-note`, { statementNote: draftNote });
    },
    onSuccess: () => {
      toast({ title: t("property-rental.noteSaved") });
      onNoteUpdated?.();
    },
    onError: () => toast({ title: t("property-rental.failedToSaveNote"), variant: "destructive" }),
  });

  const fixAllocation = useMutation({
    mutationFn: async () => {
      if (formerStatement) throw new Error(propertyRentalText("property-rental.historicalStatementsAreRead"));
      return apiRequest("POST", `/api/properties/repair/reallocate-payments/${contract.id}`, {});
    },
    onSuccess: async (res) => {
      const data = (await res.json()) as { message?: string; fixed?: number };
      toast({
        title: t("property-rental.allocationFixed"),
        description: data?.message ?? t("property-rental.paymentSReallocatedTo", { fixed: String(data?.fixed ?? 0) }),
      });
      void queryClient.invalidateQueries({ queryKey: [apiBase + "/units"] });
      onNoteUpdated?.();
    },
    onError: saveErrorToast(toast, { title: t("property-rental.fixFailed") }),
  });

  const reverseAccrual = useSaveAction({
    mutationFn: async (rowId: number) => {
      if (formerStatement) throw new Error(propertyRentalText("property-rental.historicalStatementsAreRead"));
      const res = await apiRequest("DELETE", `${apiBase}/ledger/${rowId}/accrual`);
      return res.json();
    },
    invalidate: [[apiBase + "/units"]],
    success: accrualReversedMessage(),
    onSaved: () => {
      onNoteUpdated?.();
    },
    errorTitle: t("property-rental.reversalFailed"),
  });

  // FIX #7: use backend-calculated fields when available; fall back to frontend calculation.
  // totalPaid uses allPostedPaid (all POSTED, no date filter) so future-dated posted payments
  // appear correctly in the statement.  effectivePaidAmount (with date filter) is still used
  // for the balance widget on the main listing page.
  const useBackendFields = ledger.length === 0 || ledger[0].expectedAsOf !== undefined;
  const totalExpected = formerStatement
    ? Number(formerStatement.totalExpected)
    : useBackendFields
      ? ledger.reduce((s, r) => s + (r.expectedAsOf ?? 0), 0)
      : ledger.reduce((s, r) => s + Number(r.expectedAmount), 0);
  const totalPaid = formerStatement
    ? Number(formerStatement.totalPaid)
    : useBackendFields
      ? ledger.reduce((s, r) => s + (r.allPostedPaid ?? r.effectivePaidAmount ?? Number(r.paidAmount)), 0)
      : ledger.reduce((s, r) => s + Number(r.paidAmount), 0);
  const balance = formerStatement ? Number(formerStatement.balance) : totalExpected - totalPaid;

  const handlePrint = () => {
    const historicEvidence = printHistoricalEvidence(formerStatement);
    const rows = printLedgerRows(ledger, contract.currency);
    const payRows = buildPayRows(postedPayments);
    const schedRows = buildPayRows(scheduledPayments);
    const guarRows = buildPayRows(guaranteePayments);

    const balColor = balance > 0 ? "#cc0000" : balance < 0 ? "#006600" : "#000";
    const startStr = contract.startDate ? escapeHtml(formatDatePattern(contract.startDate, "dd MMM yyyy")) : "—";

    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${propertyRentalText("property-rental.stmtTitle")} — ${escapeHtml(contract.tenantName)}</title>
    <style>
      body { font-family: Arial, sans-serif; font-size: 11px; color: #111; margin: 0; padding: 20px; }
      h1 { font-size: 18px; margin: 0 0 2px 0; color: #1a3a6b; }
      .subtitle { font-size: 12px; color: #555; margin-bottom: 16px; }
      .info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 24px; margin-bottom: 16px; background: #f4f6fb; border: 1px solid #dde3f0; border-radius: 6px; padding: 12px 16px; }
      .info-grid .lbl { font-weight: 700; color: #555; font-size: 10px; text-transform: uppercase; letter-spacing: 0.04em; }
      .info-grid .val { font-size: 12px; font-weight: 600; }
      table { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
      th { background: #1a3a6b; color: #fff; font-size: 10px; text-transform: uppercase; letter-spacing: 0.05em; text-align: left; padding: 6px 10px; }
      th.num { text-align: right; }
      td { padding: 5px 10px; border-bottom: 1px solid #eee; }
      td.num { text-align: right; font-variant-numeric: tabular-nums; }
      td.note { color: #666; }
      tr.total td { background: #e9ecf5; font-weight: 700; border-top: 2px solid #aaa; }
      h2 { font-size: 13px; margin: 20px 0 6px 0; color: #1a3a6b; }
      @media screen {
        [data-mobile-matrix] { max-width: 100%; overflow-x: auto; }
        .info-grid .val, td.note { overflow-wrap: anywhere; }
      }
      @media print { body { padding: 0; } }
    </style></head><body>
    <h1>${formerStatement ? propertyRentalText("property-rental.stmtFormerTitle") : propertyRentalText("property-rental.stmtTitle")}</h1>
    <div class="subtitle">${propertyRentalText("property-rental.stmtGenerated", { date: formatDatePattern(new Date(), "dd MMM yyyy") })}</div>
    <div class="info-grid">
      <div><div class="lbl">${propertyRentalText("property-rental.stmtTenant")}</div><div class="val">${escapeHtml(contract.tenantName)}</div></div>
      <div><div class="lbl">${propertyRentalText("property-rental.stmtStart")}</div><div class="val">${startStr}</div></div>
      <div><div class="lbl">${propertyRentalText("property-rental.stmtMonthlyRent")}</div><div class="val">${fmtMoneyCurrency(contract.rentalAmount, contract.currency)}</div></div>
      ${contract.guaranteeAmount && Number(contract.guaranteeAmount) > 0 ? `<div><div class="lbl">${propertyRentalText("property-rental.stmtGuarantee")}</div><div class="val">${fmtMoneyCurrency(contract.guaranteeAmount, contract.currency)}</div></div>` : ""}
      ${formerStatement ? `<div><div class="lbl">${propertyRentalText("property-rental.stmtEnd")}</div><div class="val">${escapeHtml(formerStatement.tenant.endDate ?? propertyRentalText("property-rental.stmtNotRecorded"))}</div></div>` : ""}
    </div>
    <div data-mobile-matrix><table>
      <thead><tr>
        <th>${propertyRentalText("property-rental.stmtMonth")}</th><th class="num">${propertyRentalText("property-rental.stmtExpected")}</th><th class="num">${propertyRentalText("property-rental.stmtPaid")}</th><th class="num">${propertyRentalText("property-rental.stmtOutstanding")}</th><th>${propertyRentalText("property-rental.stmtNotes")}</th>
      </tr></thead>
      <tbody>${rows}<tr class="total">
        <td>${propertyRentalText("property-rental.stmtTotals")}</td>
        <td class="num">${fmtMoneyCurrency(totalExpected, contract.currency)}</td>
        <td class="num">${fmtMoneyCurrency(totalPaid, contract.currency)}</td>
        <td class="num" style="color:${balColor}">${fmtMoneyCurrency(Math.abs(balance), contract.currency)}${balance < 0 ? " CR" : ""}</td>
        <td></td>
      </tr></tbody>
    </table></div>
    ${
      draftNote.trim()
        ? `<div style="margin:16px 0;padding:10px 14px;background:#f4f6fb;border:1px solid #dde3f0;border-radius:6px;font-size:11px;">
      <div style="font-weight:700;color:#555;font-size:10px;text-transform:uppercase;letter-spacing:0.04em;margin-bottom:4px;">${propertyRentalText("property-rental.stmtNote")}</div>
      <div style="white-space:pre-wrap;color:#111">${draftNote.trim().replace(/</g, "&lt;").replace(/>/g, "&gt;")}</div>
    </div>`
        : ""
    }
    ${
      postedPayments.length > 0
        ? `<h2>${propertyRentalText("property-rental.stmtHistory")}</h2>
    <div data-mobile-matrix><table><thead><tr><th>${propertyRentalText("property-rental.stmtDate")}</th><th>${propertyRentalText("property-rental.stmtFor")}</th><th class="num">${propertyRentalText("property-rental.stmtAmount")}</th><th>${propertyRentalText("property-rental.stmtNotes")}</th></tr></thead>
    <tbody>${payRows}</tbody></table></div>`
        : ""
    }
    ${
      scheduledPayments.length > 0
        ? `<h2 style="color:#b45309">${propertyRentalText("property-rental.stmtScheduled")}</h2>
    <div data-mobile-matrix><table><thead><tr><th>${propertyRentalText("property-rental.stmtDate")}</th><th>${propertyRentalText("property-rental.stmtFor")}</th><th class="num">${propertyRentalText("property-rental.stmtAmount")}</th><th>${propertyRentalText("property-rental.stmtNotes")}</th></tr></thead>
    <tbody>${schedRows}</tbody></table></div>`
        : ""
    }
    ${
      guaranteePayments.length > 0
        ? `<h2 style="color:#2155a8">${propertyRentalText("property-rental.stmtGuaranteeActivity")}</h2>
    <p style="font-size:10px;color:#888;margin:-2px 0 8px 0">${propertyRentalText("property-rental.stmtGuaranteeNote")}</p>
    <div data-mobile-matrix><table><thead><tr><th>${propertyRentalText("property-rental.stmtDate")}</th><th>${propertyRentalText("property-rental.stmtFor")}</th><th class="num">${propertyRentalText("property-rental.stmtAmount")}</th><th>${propertyRentalText("property-rental.stmtNotes")}</th></tr></thead>
    <tbody>${guarRows}</tbody></table></div>`
        : ""
    }
    ${historicEvidence}
    </body></html>`;

    printDocument(html, { features: "width=900,height=700", onBlocked: () => toast(POPUP_BLOCKED_TOAST) });
  };

  const handleExcel = async () => {
    setExportingExcel(true);
    try {
      const scope = formerStatement ? `?formerContractId=${formerStatement.tenant.contractId}` : "";
      await downloadFromUrl(`${apiBase}/units/${unitId}/statement/export${scope}`, {
        fileName: exportFileName(`rental statement ${contract.tenantName}`, "xlsx"),
      });
    } catch (error) {
      toast({
        title: t("property-rental.exportFailed"),
        description: error instanceof Error ? error.message : t("property-rental.pleaseTryAgain"),
        variant: "destructive",
      });
    } finally {
      setExportingExcel(false);
    }
  };
  return {
    apiBase,
    balance,
    contract,
    draftNote,
    exportingExcel,
    fixAllocation,
    guaranteePayments,
    handleExcel,
    handlePrint,
    isAdmin,
    ledger,
    ledgerCards,
    noteChanged,
    paymentCards,
    postedPayments,
    readOnly,
    reverseAccrual,
    saveNote,
    scheduledCards,
    scheduledPayments,
    setDraftNote,
    totalExpected,
    totalPaid,
  };
}
