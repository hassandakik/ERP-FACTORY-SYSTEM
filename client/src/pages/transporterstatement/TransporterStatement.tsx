import { PlainPageTitle } from "@/components/PlainPageTitle";
import { formatDate, formatDateTime } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { ErpMobileFilters } from "@/components/ui/erp-mobile-filters";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { Label } from "@/components/ui/label";
import { TrendingDown, TrendingUp, Minus, RefreshCw, MessageCircle } from "lucide-react";
import { cn } from "@/lib/utils";

import { useDisplayUsdNumberFormatter } from "@/hooks/use-display-usd-formatter";
import { SettingsPopover } from "./components/SettingsPopover";
import { useTransporterStatementModel } from "./TransporterStatementModel";
import { TransporterStatementTable } from "./TransporterStatementTable";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { transporterstatementCatalog } from "@/i18n/catalog/transporterstatement";
/** First and last day of the statement. */
function StatementPeriodFilter({ m }: { m: ReturnType<typeof useTransporterStatementModel> }) {
  const { t } = useModuleTranslation(transporterstatementCatalog);
  return (
    <div className="flex w-full flex-col gap-1 sm:w-auto">
      <Label className="text-xs text-muted-foreground">{t("transporterstatement.period")}</Label>
      <ReportPeriodFilter
        scopeKey={String(m.selectedAccountId)}
        value={{
          fromDate: m.dateFrom,
          toDate: m.dateTo,
          preset: m.dateFrom || m.dateTo ? "custom" : "all_time",
        }}
        onChange={(v) => {
          m.setDateFrom(v.fromDate);
          m.setDateTo(v.toDate);
        }}
        data-testid="transporter-statement-period"
      />
    </div>
  );
}

// ─── Types ───────────────────────────────────────────────────────────────────

export default function TransporterStatement({ embedded }: { embedded?: boolean }) {
  const { t, tNode } = useModuleTranslation(transporterstatementCatalog);
  const m = useTransporterStatementModel();

  const renderMessageCircle = () =>
    m.selectedAccountId && (
      <>
        {!m.isViewer && (
          <Button
            variant="outline"
            onClick={() => m.reallocateMutation.mutate()}
            disabled={m.reallocateMutation.isPending}
            data-testid="btn-reallocate"
          >
            <RefreshCw className={cn("h-4 w-4 me-2", m.reallocateMutation.isPending && "animate-spin")} />
            {m.reallocateMutation.isPending ? t("transporterstatement.running") : t("transporterstatement.reallocate")}
          </Button>
        )}
        {!m.isViewer && (
          <Button
            variant="outline"
            onClick={voidAsync(m.handleSendWhatsApp)}
            disabled={m.waSending || !m.statement}
            data-testid="btn-send-whatsapp"
          >
            <MessageCircle className={cn("h-4 w-4 me-2", m.waSending && "animate-pulse")} />
            {m.waSending ? t("transporterstatement.sending") : t("transporterstatement.sendWhatsapp")}
          </Button>
        )}
        <ExportButton
          label={t("transporterstatement.exportImage")}
          busy={m.pdfExporting}
          onClick={voidAsync(m.handleExportPDF)}
          disabled={!m.statement}
          data-testid="btn-print"
        />
      </>
    );
  return (
    <>
      {/* ── Print stylesheet ─────────────────────────────────────────────── */}
      <style>{`
        @media print {
          body * { visibility: hidden; }
          #transporter-print-area,
          #transporter-print-area * { visibility: visible; }
          #transporter-print-area { position: absolute; inset: 0; padding: 24px; }

          .print\\:hidden { display: none !important; }

          #transporter-print-area .print-header {
            margin-bottom: 16px;
          }
          #transporter-print-area .print-header h1 {
            font-size: 22px;
            font-weight: 700;
            margin: 0 0 2px;
          }
          #transporter-print-area .print-header p {
            font-size: 13px;
            color: #555;
            margin: 0;
          }

          #transporter-print-area table {
            width: 100%;
            border-collapse: collapse;
            font-size: 11px;
          }
          #transporter-print-area thead tr {
            background: #0d7c66;
            color: white;
          }
          #transporter-print-area thead th {
            padding: 6px 8px;
            text-align: left;
            font-weight: 600;
          }
          #transporter-print-area thead th.text-right {
            text-align: right;
          }
          #transporter-print-area tbody tr:nth-child(even) {
            background: #f0faf8;
          }
          #transporter-print-area tbody td {
            padding: 5px 8px;
            border-bottom: 1px solid #e0e0e0;
          }
          #transporter-print-area tbody td.text-right {
            text-align: right;
          }
          #transporter-print-area .print-footer {
            margin-top: 16px;
            font-size: 10px;
            color: #888;
            text-align: right;
          }
          #transporter-print-area .summary-row td {
            background: #e6f7f3;
            font-weight: 600;
          }
        }
      `}</style>

      <div id="transporter-print-area" className={cn("flex flex-col h-full overflow-hidden", embedded ? "" : "p-4")}>
        {/* ── Print header (only visible when printing) ─── */}
        <div className="print-header hidden print:block">
          <PlainPageTitle>{m.selectedTransporter?.name ?? t("transporterstatement.transporter")}</PlainPageTitle>
          <p>
            {tNode("transporterstatement.statementOfAccountsPrinted", {
              toLocaleDateString: formatDate(new Date()),
            })}
          </p>
        </div>

        {/* ── Toolbar (hidden when printing) ──────────── */}
        <div className="flex flex-wrap items-end gap-3 mb-4 shrink-0 print:hidden">
          <ErpMobileFilters
            label={t("transporterstatement.transporterStatementFilters")}
            primary={m.transporterControl}
            activeCount={m.customPeriodCount}
            onClear={m.resetPeriod}
            className="w-full"
            data-testid="transporter-statement-filters"
          >
            {(layout) => (
              <>
                {layout === "inline" && m.transporterControl}
                <StatementPeriodFilter m={m} />
              </>
            )}
          </ErpMobileFilters>
          <div className="flex w-full flex-wrap items-center gap-2 sm:ms-auto sm:w-auto">
            {renderMessageCircle()}
            {m.selectedAccountId && m.statement && !m.isTester && !m.isViewer && (
              <SettingsPopover
                accountId={parseInt(m.selectedAccountId)}
                paymentTermsDays={m.statement.paymentTermsDays}
                onSaved={m.handleSettingsSaved}
              />
            )}
          </div>
        </div>

        {/* ── Summary strip ────────────────────────────── */}
        <TransporterStatementSummary m={m} />

        {/* ── Table ────────────────────────────────────── */}
        <TransporterStatementTable m={m} />

        {/* Print footer */}
        <div className="print-footer hidden print:block">
          {tNode("transporterstatement.printedOn", {
            value: formatDateTime(new Date()),
            name: m.selectedTransporter?.name,
          })}
        </div>

        {m.isFetching && !m.loadingStatement && (
          <p className="text-xs text-muted-foreground mt-1 shrink-0 print:hidden">
            {t("transporterstatement.refreshing")}
          </p>
        )}
      </div>
    </>
  );
}

function TransporterStatementSummary({ m }: { m: ReturnType<typeof useTransporterStatementModel> }) {
  const { t, tNode } = useModuleTranslation(transporterstatementCatalog);
  const fmtNum = useDisplayUsdNumberFormatter();
  if (!m.selectedAccountId || !m.statement || !m.stats) return null;
  return (
    <div className="flex flex-wrap gap-3 mb-4 shrink-0 print:hidden">
      <div className="flex items-center gap-2 rounded-md border bg-card px-3 py-2 text-sm">
        <TrendingDown className="h-4 w-4 text-destructive" />
        <span className="text-muted-foreground">{t("transporterstatement.totalPaid")}</span>
        <span className="font-medium tabular-nums">{fmtNum(String(m.stats.totalDebit))}</span>
      </div>
      <div className="flex items-center gap-2 rounded-md border bg-card px-3 py-2 text-sm">
        <TrendingUp className="h-4 w-4 text-success-soft-foreground" />
        <span className="text-muted-foreground">{t("transporterstatement.totalCharged")}</span>
        <span className="font-medium tabular-nums">{fmtNum(String(m.stats.totalCredit))}</span>
      </div>
      <div className="flex items-center gap-2 rounded-md border bg-card px-3 py-2 text-sm">
        <Minus className="h-4 w-4 text-muted-foreground" />
        <span className="text-muted-foreground">{t("transporterstatement.outstanding")}</span>
        <span
          className={cn(
            "font-medium tabular-nums",
            m.closingBal > 0 ? "text-warning-soft-foreground" : m.closingBal < 0 ? "text-success-soft-foreground" : ""
          )}
        >
          {fmtNum(m.statement.closingBalance)}
          {m.closingBal > 0 && <span className="ms-1 text-xs">{t("transporterstatement.cr")}</span>}
          {m.closingBal < 0 && <span className="ms-1 text-xs">{t("transporterstatement.dr")}</span>}
        </span>
      </div>
      {m.stats.overdueCount > 0 && (
        <div className="flex items-center gap-2 rounded-md border bg-destructive/10 px-3 py-2 text-sm">
          <span className="text-destructive font-medium">
            {tNode("transporterstatement.overdue", { overdueCount: m.stats.overdueCount })}
          </span>
        </div>
      )}
    </div>
  );
}
