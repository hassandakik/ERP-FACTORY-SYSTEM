import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useCompany } from "@/contexts/CompanyContext";
import { apiRequest, queryClient } from "@/lib/queryClient";
import {
  parseCorrectionPaste,
  parseCorrectionRows,
  validQuantity,
  type CorrectionInput,
} from "./bulkStockCorrectionInput";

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
  const { selectedCompany } = useCompany();
  if (!selectedCompany || selectedCompany.companyType !== "erp")
    return <PageHeader title="Bulk Stock Correction" meta="Select an ERP company." />;
  return (
    <CorrectionWorkspace key={selectedCompany.id} companyId={selectedCompany.id} companyName={selectedCompany.name} />
  );
}

function CorrectionWorkspace({ companyId, companyName }: { companyId: number; companyName: string }) {
  const [paste, setPaste] = useState("");
  const [rows, setRows] = useState<CorrectionInput[]>([]);
  const [preview, setPreview] = useState<Preview[]>([]);
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  function reset(next: CorrectionInput[]) {
    setRows(next);
    setPreview([]);
    setConfirmed(false);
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
      if (!sheet) throw new Error("The workbook has no worksheet.");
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
    setConfirmed(false);
    setPreview([]);
    try {
      const response = await apiRequest("POST", endpoint + "/preview", {
        companyId,
        rows: rows.map(({ date, location, name, produced }) => ({ date, location, name, produced })),
      });
      const result = (await response.json()) as { rows: Preview[] };
      if (result.rows.length !== rows.length) throw new Error("Incomplete preview. Try again.");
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
  const ready =
    preview.length === rows.length &&
    selected.length > 0 &&
    valid &&
    !duplicate &&
    reason.trim().length >= 3 &&
    confirmed &&
    !receipt;
  async function apply() {
    if (!ready) return;
    setBusy(true);
    setError("");
    try {
      const response = await apiRequest("POST", endpoint + "/apply", {
        companyId,
        reason: reason.trim(),
        confirm: true,
        selections: selected,
      });
      setReceipt((await response.json()) as Receipt);
      setPreview([]);
      setConfirmed(false);
      await queryClient.invalidateQueries();
    } catch (e) {
      setError(errorText(e) + " Run a fresh preview before retrying.");
      setPreview([]);
      setConfirmed(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4 p-4">
      <PageHeader
        title="Bulk Stock Correction"
        meta={companyName}
        subtitle="Reduce historical production quantities without opening vouchers one at a time."
      />
      <Card className="space-y-3 p-4">
        <label htmlFor="correction-paste" className="text-sm font-medium">
          Paste stock history or import Excel
        </label>
        <Textarea
          id="correction-paste"
          rows={5}
          value={paste}
          disabled={busy}
          placeholder={"Date\tStock In\tLocation\tItem Name\tQty Produced\tQty to Remove"}
          onChange={(e) => {
            setPaste(e.target.value);
            reset([]);
          }}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button disabled={busy || !paste.trim()} onClick={loadPaste}>
            Load pasted rows
          </Button>
          <Input
            aria-label="Import Excel or CSV"
            className="max-w-xs"
            type="file"
            accept=".xlsx,.csv"
            disabled={busy}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void loadFile(file);
              e.target.value = "";
            }}
          />
          <Button variant="outline" disabled={busy || !rows.length || !!receipt} onClick={() => void runPreview()}>
            Find original vouchers
          </Button>
        </div>
        <p className="text-sm text-muted-foreground">
          Use MM/DD/YYYY or YYYY-MM-DD. Blank removal quantities are skipped. Only exact date, location, item and
          produced-quantity matches can be applied.
        </p>
      </Card>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {receipt && (
        <Card className="p-4" role="status">
          Completed: {receipt.removed} units removed from {receipt.lines} lines in {receipt.vouchers} vouchers. Reload a
          new list to start another correction.
        </Card>
      )}
      {rows.length > 0 && (
        <Card className="space-y-3 p-4">
          <div className="flex flex-wrap justify-between gap-2">
            <p className="font-medium">
              {rows.length} rows · {preview.filter((p) => p.match).length} matched ·{" "}
              {total.toFixed(3).replace(/\.?0+$/, "") || "0"} units to remove
            </p>
            <Button
              variant="outline"
              disabled={busy || !!receipt || !preview.some((p) => p.match)}
              onClick={() => {
                setRows((old) =>
                  old.map((r, i) => ({ ...r, remove: preview[i]?.match ? String(r.produced) : r.remove }))
                );
                setConfirmed(false);
              }}
            >
              Set matched rows to full removal
            </Button>
          </div>
          <div className="overflow-x-auto">
            <Table mobileLayout="cards">
              <TableHeader>
                <TableRow>
                  {[
                    "Date",
                    "Location",
                    "Item",
                    "Produced",
                    "Qty to remove",
                    "Remaining",
                    "Original voucher / status",
                  ].map((label) => (
                    <TableHead key={label}>{label}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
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
                        aria-label={"Quantity to remove row " + (i + 1)}
                        value={r.remove}
                        disabled={busy || !!receipt}
                        onChange={(e) => {
                          const remove = e.target.value;
                          setRows((old) => old.map((row, j) => (j === i ? { ...row, remove } : row)));
                          setConfirmed(false);
                        }}
                      />
                    </TableCell>
                    <TableCell>
                      {validQuantity(Number(r.remove)) && Number(r.remove) <= r.produced
                        ? Number((r.produced - Number(r.remove)).toFixed(3))
                        : "Invalid"}
                    </TableCell>
                    <TableCell>{preview[i]?.match?.voucherNumber ?? preview[i]?.message ?? "Not previewed"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          {duplicate && (
            <p role="alert" className="text-sm text-destructive">
              Duplicate original line selected. Clear one of the removal quantities.
            </p>
          )}
          {!valid && (
            <p role="alert" className="text-sm text-destructive">
              Every nonzero removal must be within the produced quantity and matched to an original voucher.
            </p>
          )}
          <label htmlFor="correction-reason" className="text-sm font-medium">
            Correction reason (required)
          </label>
          <Input
            id="correction-reason"
            value={reason}
            maxLength={500}
            disabled={busy || !!receipt}
            onChange={(e) => {
              setReason(e.target.value);
              setConfirmed(false);
            }}
          />
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={confirmed}
              disabled={busy || !!receipt}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            I confirm these changes reduce the original production and update stock and accounting. An empty voucher
            will be cancelled. This reduces current inventory and can create negative stock under existing ERP rules.
          </label>
          <Button disabled={!ready || busy} onClick={() => void apply()}>
            {busy ? "Processing…" : "Apply stock corrections"}
          </Button>
        </Card>
      )}
    </div>
  );
}
