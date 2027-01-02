import { ErrorText } from "@/components/error-help/ErrorText";
import { useState } from "react";
import { QuietPageHeader } from "@/components/QuietPageHeader";
import { CorrectionCheck } from "./CorrectionCheck";
import { CorrectionFigures } from "./CorrectionFigures";
import { CorrectionSources } from "./CorrectionSources";
import { Card } from "@/components/ui/card";
import { useCompany } from "@/contexts/CompanyContext";
import { apiRequest } from "@/lib/queryClient";
import {
  parseCorrectionPaste,
  parseCorrectionRows,
  validQuantity,
  type CorrectionInput,
} from "./bulkStockCorrectionInput";
import type { CorrectionPreview as Preview } from "./StockCorrectionHeadings";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { bulkStockCorrectionText, bulkStockCorrectionCatalog } from "@/i18n/catalog/bulk-stock-correction";
import { refreshListsAndWait } from "@/lib/refreshGroups";

type Receipt = { vouchers: number; lines: number; removed: number };
const endpoint = "/api/stock-adjustments/bulk-correction";
const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

export default function BulkStockCorrection() {
  const { t } = useModuleTranslation(bulkStockCorrectionCatalog);
  const { selectedCompany } = useCompany();
  if (!selectedCompany || selectedCompany.companyType !== "erp")
    return (
      <QuietPageHeader
        title={t("bulk-stock-correction.bulkStockCorrection")}
        meta={t("bulk-stock-correction.selectAnErpCompany")}
      />
    );
  return (
    <CorrectionWorkspace key={selectedCompany.id} companyId={selectedCompany.id} companyName={selectedCompany.name} />
  );
}

function CorrectionWorkspace({ companyId, companyName }: { companyId: number; companyName: string }) {
  const { t } = useModuleTranslation(bulkStockCorrectionCatalog);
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
      await refreshListsAndWait([{}]);
    } catch (e) {
      setError(bulkStockCorrectionText("bulk-stock-correction.eRunAFreshPreview", { e: errorText(e) }));
      setPreview([]);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-4 p-4">
      <QuietPageHeader
        title={t("bulk-stock-correction.bulkStockCorrection")}
        meta={companyName}
        subtitle={t("bulk-stock-correction.reduceHistoricalProductionQuan")}
      />
      {rows.length > 0 && <CorrectionFigures rows={rows.length} preview={preview} total={total} />}
      <CorrectionSources
        {...{ paste, busy, setPaste, reset, loadPaste, loadFile }}
        canFind={rows.length > 0 && !receipt}
        onFind={() => void runPreview()}
      />
      {error && (
        <ErrorText role="alert" className="text-sm text-destructive">
          {error}
        </ErrorText>
      )}
      {receipt && <CompletedUnitsCard receipt={receipt} />}
      {rows.length > 0 && (
        <CorrectionCheck
          {...{ rows, preview, total, busy, duplicate, valid, ready, setRows }}
          applied={!!receipt}
          onCancel={() => setPreview([])}
          onApply={() => void apply()}
        />
      )}
    </div>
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
