import { ErrorText } from "@/components/error-help/ErrorText";
import { type SetStateAction, type Dispatch, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import { useCompany } from "@/contexts/CompanyContext";
import { apiRequest, queryClient } from "@/lib/queryClient";
import {
  parseCorrectionPaste,
  parseCorrectionRows,
  validQuantity,
  type CorrectionInput,
} from "./bulkStockCorrectionInput";
import { StockCorrectionHeadings, CorrectionFilePicker } from "./StockCorrectionHeadings";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { bulkStockCorrectionText, bulkStockCorrectionCatalog } from "@/i18n/catalog/bulk-stock-correction";

type Match = {
  voucherId: number;
  voucherNumber: string;
  lineId: number;
  itemCode: string;
  token: string;
  produced: number;
};
type Preview = { match: Match | null; message: string };
type Receipt = { vouchers: number; lines: number; removed: number };
const endpoint = "/api/stock-adjustments/bulk-correction";
const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

export default function BulkStockCorrection() {
  const { t } = useModuleTranslation(bulkStockCorrectionCatalog);
  const { selectedCompany } = useCompany();
  if (!selectedCompany || selectedCompany.companyType !== "erp")
    return (
      <PageHeader
        title={t("bulk-stock-correction.bulkStockCorrection")}
        meta={t("bulk-stock-correction.selectAnErpCompany")}
      />
    );
  return (
    <CorrectionWorkspace key={selectedCompany.id} companyId={selectedCompany.id} companyName={selectedCompany.name} />
  );
}

function CorrectionWorkspace({ companyId, companyName }: { companyId: number; companyName: string }) {
  const { t, tNode } = useModuleTranslation(bulkStockCorrectionCatalog);
  const [paste, setPaste] = useState("");
  const [rows, setRows] = useState<CorrectionInput[]>([]);
  const [preview, setPreview] = useState<Preview[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  function reset(next: CorrectionInput[]) {
    setRows(next);
    setPreview([]);
    setReceipt(null);
    setError("");
  }
  function loadPaste() {
    try {
      reset(parseCorrectionPaste(paste));
    } catch (e) {
      reset([]);
      setError(errorText(e));
    }
  }
  async function loadFile(file: File) {
    const { read, utils } = await import("@/lib/excelHelper");
    setBusy(true);
    reset([]);
    try {
      const wb = await read(file);
      const sheet = wb.Sheets[wb.SheetNames[0]];
      if (!sheet) throw new Error(t("bulk-stock-correction.theWorkbookHasNo"));
      reset(parseCorrectionRows(utils.sheet_to_json<unknown[]>(sheet, { header: 1 })));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function runPreview() {
    setBusy(true);
    setError("");
    setPreview([]);
    try {
      const response = await apiRequest("POST", endpoint + "/preview", {
        companyId,
        rows: rows.map(({ date, location, name, produced }) => ({ date, location, name, produced })),
      });
      const result = (await response.json()) as { rows: Preview[] };
      if (result.rows.length !== rows.length) throw new Error(t("bulk-stock-correction.incompletePreviewTryAgain"));
      setPreview(result.rows);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  const selected = rows.flatMap((row, i) => {
    const match = preview[i]?.match;
    return match && Number(row.remove) > 0
      ? [{ voucherId: match.voucherId, lineId: match.lineId, token: match.token, remove: Number(row.remove) }]
      : [];
  });
  const valid = rows.every(
    (row, i) =>
      row.remove === "" ||
      (validQuantity(Number(row.remove)) &&
        Number(row.remove) <= row.produced &&
        (Number(row.remove) === 0 || !!preview[i]?.match))
  );
  const duplicate = new Set(selected.map((s) => s.lineId)).size !== selected.length;
  const total = selected.reduce((n, s) => n + s.remove, 0);
  const ready = getPreviewRows(preview, rows, selected, valid, duplicate) && !receipt;
  async function apply() {
    if (!ready) return;
    setBusy(true);
    setError("");
    try {
      const response = await apiRequest("POST", endpoint + "/apply", {
        companyId,
        reason: "Reduce production quantities from bulk stock correction preview",
        confirm: true,
        selections: selected,
      });
      setReceipt((await response.json()) as Receipt);
      setPreview([]);
      await queryClient.invalidateQueries();
    } catch (e) {
      setError(bulkStockCorrectionText("bulk-stock-correction.eRunAFreshPreview", { e: errorText(e) }));
      setPreview([]);
    } finally {
      setBusy(false);
    }
  }
  const renderCorrectionFilePicker = () => (
    <div className="flex flex-wrap items-center gap-2">
      <Button disabled={busy || !paste.trim()} onClick={loadPaste}>
        {t("bulk-stock-correction.loadPastedRows")}
      </Button>
      <CorrectionFilePicker {...{ busy, loadFile }} />
      <Button variant="outline" disabled={busy || !rows.length || !!receipt} onClick={() => void runPreview()}>
        {t("bulk-stock-correction.findOriginalVouchers")}
      </Button>
    </div>
  );
  return (
    <div className="space-y-4 p-4">
      <PageHeader
        title={t("bulk-stock-correction.bulkStockCorrection")}
        meta={companyName}
        subtitle={t("bulk-stock-correction.reduceHistoricalProductionQuan")}
      />
      <Card className="space-y-3 p-4">
        <label htmlFor="correction-paste" className="text-sm font-medium">
          {t("bulk-stock-correction.pasteStockHistory")}
        </label>
        <CorrectionPasteInput paste={paste} busy={busy} setPaste={setPaste} reset={reset} />
        {renderCorrectionFilePicker()}
        <p className="text-sm text-muted-foreground">{t("bulk-stock-correction.useMmDdYyyy")}</p>
      </Card>
      {error && (
        <ErrorText role="alert" className="text-sm text-destructive">
          {error}
        </ErrorText>
      )}
      {receipt && <CompletedUnitsCard receipt={receipt} />}
      {rows.length > 0 && (
        <Card className="space-y-3 p-4">
          <div className="flex flex-wrap justify-between gap-2">
            <p className="font-medium">
              {tNode("bulk-stock-correction.rows", { count: rows.length })} {preview.filter((p) => p.match).length}{" "}
              {tNode("bulk-stock-correction.matchedUnitsRemove", {
                total: total.toFixed(3).replace(/\.?0+$/, "") || "0",
              })}
            </p>
            <Button
              variant="outline"
              disabled={busy || !!receipt || !preview.some((p) => p.match)}
              onClick={() => {
                setRows((old) =>
                  old.map((r, i) => ({ ...r, remove: preview[i]?.match ? String(r.produced) : r.remove }))
                );
              }}
            >
              {t("bulk-stock-correction.setMatchedRowsFull")}
            </Button>
          </div>
          <div className="overflow-x-auto">
            <Table mobileLayout="cards">
              <StockCorrectionHeadings />
              <TableBody>
                {rows.map((r, i) => (
                  <TableRow key={i}>
                    <TableCell>{r.date}</TableCell>
                    <TableCell>{r.location}</TableCell>
                    <TableCell>{r.name}</TableCell>
                    <TableCell>{r.produced}</TableCell>
                    <TableCell>
                      <Input
                        type="number"
                        min={0}
                        max={r.produced}
                        step="0.001"
                        className="w-28"
                        aria-label={bulkStockCorrectionText("bulk-stock-correction.quantityToRemoveRowNumber", {
                          number: i + 1,
                        })}
                        value={r.remove}
                        disabled={busy || !!receipt}
                        onChange={(e) => {
                          const remove = e.target.value;
                          setRows((old) => old.map((row, j) => (j === i ? { ...row, remove } : row)));
                        }}
                      />
                    </TableCell>
                    <TableCell>
                      {validQuantity(Number(r.remove)) && Number(r.remove) <= r.produced
                        ? Number((r.produced - Number(r.remove)).toFixed(3))
                        : t("bulk-stock-correction.invalid")}
                    </TableCell>
                    <TableCell>
                      {preview[i]?.match?.voucherNumber ??
                        preview[i]?.message ??
                        t("bulk-stock-correction.notPreviewed")}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          {duplicate && (
            <ErrorText role="alert" className="text-sm text-destructive">
              {t("bulk-stock-correction.duplicateOriginal")}
            </ErrorText>
          )}
          {!valid && (
            <ErrorText role="alert" className="text-sm text-destructive">
              {t("bulk-stock-correction.everyNonzeroRemoval")}
            </ErrorText>
          )}
          <p className="text-sm">{t("bulk-stock-correction.confirmingReduces")}</p>
          <Button variant="outline" disabled={busy || !preview.length} onClick={() => setPreview([])}>
            {t("bulk-stock-correction.cancelPreview")}
          </Button>
          <Button variant="destructive" disabled={!ready || busy} onClick={() => void apply()}>
            {busy ? t("bulk-stock-correction.processing") : t("bulk-stock-correction.confirmStock")}
          </Button>
        </Card>
      )}
    </div>
  );
}

function CorrectionPasteInput({
  paste,
  busy,
  setPaste,
  reset,
}: {
  paste: string;
  busy: boolean;
  setPaste: Dispatch<SetStateAction<string>>;
  reset: (next: CorrectionInput[]) => void;
}) {
  const { t } = useModuleTranslation(bulkStockCorrectionCatalog);
  return (
    <Textarea
      id="correction-paste"
      rows={5}
      value={paste}
      disabled={busy}
      placeholder={t("bulk-stock-correction.dateStockLocation")}
      onChange={(e) => {
        setPaste(e.target.value);
        reset([]);
      }}
    />
  );
}

function CompletedUnitsCard({ receipt }: { receipt: Receipt }) {
  const { tNode } = useModuleTranslation(bulkStockCorrectionCatalog);
  return (
    <Card className="p-4" role="status">
      {tNode("bulk-stock-correction.completedUnits", {
        removed: receipt.removed,
        lines: receipt.lines,
        vouchers: receipt.vouchers,
      })}
    </Card>
  );
}

function getPreviewRows(
  preview: Preview[],
  rows: CorrectionInput[],
  selected: { voucherId: number; lineId: number; token: string; remove: number }[],
  valid: boolean,
  duplicate: boolean
) {
  return preview.length === rows.length && selected.length > 0 && valid && !duplicate;
}
