import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight, Download, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiRequest } from "@/lib/queryClient";
import { read, utils, writeFile } from "@/lib/excelHelper";
import { confirmAction } from "@/components/ConfirmHost";
import {
  MAX_FACTORY_TRANSFER_REFS,
  parseFactoryTransferColumn,
  type FactoryTransferInput,
  type FactoryTransferReceipt,
} from "@shared/factoryRefStockTransfer";

import {
  type FactoryLostBaleInput,
  type FactoryLostBaleRow,
  type FactoryLostBatchReceipt,
} from "@shared/factoryLostBales";
import { FactoryLostBaleList } from "./FactoryLostBaleList";

type Preview = ({ kind: "transfer"; input: FactoryTransferInput } | { kind: "lost"; input: FactoryLostBaleInput }) & {
  rows: FactoryLostBaleRow[];
  requestId: string;
};

const BASE = "/api/factory/ref-stock-transfers";
type Options = { locations: { id: number; name: string }[]; businessDate: string };
const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));
async function downloadRows(filename: string, rows: FactoryLostBaleRow[]) {
  const workbook = utils.book_new();
  utils.book_append_sheet(
    workbook,
    utils.aoa_to_sheet([
      ["REF CODE", "Article", "Product", "Weight (kg)", "Validation", "Last known location", "Status"],
      ...rows.map((row) => [
        row.reference,
        row.articleCode ?? "",
        row.productName ?? "",
        row.weightKg ?? "",
        row.error ?? "",
        row.locationName ?? "",
        row.status ?? "",
      ]),
    ]),
    "REF codes"
  );
  const sheet = workbook.getWorksheet("REF codes");
  [24, 18, 36, 16, 60, 28, 18].forEach((width, index) => {
    if (sheet) sheet.getColumn(index + 1).width = width;
  });
  await writeFile(workbook, filename + ".xlsx");
}
async function readReferences(file: File) {
  if (file.size > 10 * 1024 * 1024) throw new Error("The spreadsheet must be under 10 MB.");
  if (/\.csv$/i.test(file.name)) return parseFactoryTransferColumn(await file.text());
  const workbook = await read(await file.arrayBuffer());
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet) throw new Error("No worksheet found.");
  const rows = utils.sheet_to_json<string[]>(sheet, { header: 1, defval: "" });
  return parseFactoryTransferColumn(rows.map((row) => String(row[0] ?? "")).join("\n"));
}
export function useRefTransferOptions(companyId: number) {
  return useQuery<Options>({
    queryKey: [BASE, "options", companyId],
    queryFn: async () => (await apiRequest("GET", BASE + "/options?expectedCompanyId=" + companyId)).json(),
    enabled: companyId > 0,
    retry: false,
    staleTime: 0,
  });
}

export default function FactoryRefStockTransfer({ companyId, options }: { companyId: number; options: Options }) {
  const queryClient = useQueryClient();
  const [markLost, setMarkLost] = useState(false);
  const [postedLost, setPostedLost] = useState<FactoryLostBatchReceipt | null>(null);
  const [source, setSource] = useState("");
  const [destination, setDestination] = useState("");
  const [notes, setNotes] = useState("");
  const [text, setText] = useState("");
  const [scan, setScan] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [posted, setPosted] = useState<FactoryTransferReceipt | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const history = useQuery<FactoryTransferReceipt[]>({
    queryKey: [BASE, companyId],
    queryFn: async () => (await apiRequest("GET", BASE + "?expectedCompanyId=" + companyId)).json(),
    retry: false,
    staleTime: 0,
  });
  const refs = parseFactoryTransferColumn(text);
  const invalidCount = preview?.rows.filter((row) => row.error).length ?? 0;
  const reset = () => {
    setPreview(null);
    setError("");
    setPosted(null);
    setPostedLost(null);
  };
  const invalidInput =
    !refs.length ||
    refs.length > MAX_FACTORY_TRANSFER_REFS ||
    (!markLost && (!source || !destination || source === destination));
  async function validate() {
    if (invalidInput) {
      setError(
        markLost
          ? "Enter 1–" + MAX_FACTORY_TRANSFER_REFS + " REF codes."
          : "Choose two different locations and enter 1–" + MAX_FACTORY_TRANSFER_REFS + " REF codes."
      );
      return;
    }
    setBusy(true);
    reset();
    try {
      const common = { expectedCompanyId: companyId, references: refs, notes: notes.trim() };
      const requestId = crypto.randomUUID();
      if (markLost) {
        const input: FactoryLostBaleInput = { ...common, ...(source ? { sourceLocationId: Number(source) } : {}) };
        const response = await apiRequest("POST", BASE + "/lost/preview", input);
        setPreview({ kind: "lost", input, rows: await response.json(), requestId });
      } else {
        const input: FactoryTransferInput = {
          ...common,
          sourceLocationId: Number(source),
          destinationLocationId: Number(destination),
        };
        const response = await apiRequest("POST", BASE + "/preview", input);
        setPreview({ kind: "transfer", input, rows: await response.json(), requestId });
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  async function confirmTransfer() {
    if (!preview || invalidCount || busy) return;
    if (
      !(await confirmAction(
        preview.kind === "lost"
          ? {
              title: "Mark " + preview.rows.length + " bales LOST?",
              description: "Their book value remains unchanged.",
              tone: "destructive",
            }
          : { title: "Move " + preview.rows.length + " bales to the destination?" }
      ))
    )
      return;
    setBusy(true);
    setError("");
    try {
      const response = await apiRequest("POST", BASE + (preview.kind === "lost" ? "/lost/confirm" : "/confirm"), {
        ...preview.input,
        requestId: preview.requestId,
      });
      if (preview.kind === "lost") setPostedLost(await response.json());
      else setPosted(await response.json());
      setPreview(null);
      setText("");
      setScan("");
      setNotes("");
      await queryClient.invalidateQueries();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  async function reverseTransfer(receipt: FactoryTransferReceipt) {
    if (busy) return;
    if (
      !(await confirmAction({
        title: "Reverse all " + receipt.items.length + " REF codes in this transfer?",
        tone: "destructive",
      }))
    )
      return;
    setBusy(true);
    setError("");
    try {
      const response = await apiRequest("POST", BASE + "/reverse", {
        expectedCompanyId: companyId,
        voucherNumber: receipt.voucherNumber,
      });
      setPosted(await response.json());
      setPreview(null);
      await queryClient.invalidateQueries();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  const exportRows = (name: string, rows: FactoryLostBaleRow[]) => {
    void downloadRows(name, rows).catch((err) => setError(errorMessage(err)));
  };
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ArrowLeftRight className="h-5 w-5" /> Stock Transfer — REF codes
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            {markLost
              ? "Mark missing physical bales as LOST. They stay in net position and book inventory, with their last known location, but are unavailable for Factory loading and sales."
              : "Move physical bales between locations in the same factory. Company inventory value and account balances are unchanged."}
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <Button
              variant={!markLost ? "default" : "outline"}
              disabled={busy}
              onClick={() => {
                reset();
                setMarkLost(false);
              }}
            >
              Stock transfer
            </Button>
            <Button
              variant={markLost ? "default" : "outline"}
              disabled={busy}
              onClick={() => {
                reset();
                setMarkLost(true);
              }}
            >
              Mark as lost
            </Button>
          </div>
          <fieldset disabled={busy} className="space-y-4">
            <div className="grid gap-3 md:grid-cols-3">
              <label className="space-y-1 text-sm">
                {markLost ? "Last known location (optional)" : "From location"}
                <select
                  className="block w-full rounded-md border bg-background p-2"
                  value={source}
                  onChange={(e) => {
                    reset();
                    setSource(e.target.value);
                  }}
                >
                  <option value="">{markLost ? "All locations" : "Select source"}</option>
                  {options.locations.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </label>
              {!markLost && (
                <label className="space-y-1 text-sm">
                  To location
                  <select
                    className="block w-full rounded-md border bg-background p-2"
                    value={destination}
                    onChange={(e) => {
                      reset();
                      setDestination(e.target.value);
                    }}
                  >
                    <option value="">Select destination</option>
                    {options.locations
                      .filter((l) => String(l.id) !== source)
                      .map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name}
                        </option>
                      ))}
                  </select>
                </label>
              )}
              <label className="space-y-1 text-sm">
                Business date
                <Input value={options.businessDate} readOnly />
              </label>
            </div>
            <label className="block space-y-1 text-sm">
              Notes
              <Input
                maxLength={500}
                value={notes}
                onChange={(e) => {
                  reset();
                  setNotes(e.target.value);
                }}
              />
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm">
                <Upload className="h-4 w-4" /> Import Excel / CSV
                <input
                  aria-label="Import Excel REF codes"
                  className="sr-only"
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    setBusy(true);
                    reset();
                    try {
                      const list = await readReferences(file);
                      if (list.length > MAX_FACTORY_TRANSFER_REFS)
                        throw new Error("Maximum 5,000 REF codes per transfer.");
                      setText(list.join("\n"));
                    } catch (err) {
                      setError(errorMessage(err));
                    } finally {
                      setBusy(false);
                    }
                  }}
                />
              </label>
              <Button type="button" variant="outline" onClick={() => exportRows("REF-stock-transfer-template", [])}>
                <Download className="mr-2 h-4 w-4" /> Template
              </Button>
            </div>
            <label className="block space-y-1 text-sm">
              Paste REF codes (one per row or first Excel column)
              <Textarea
                rows={8}
                value={text}
                onChange={(e) => {
                  reset();
                  setText(e.target.value);
                }}
                placeholder="REF000001"
              />
            </label>
            <label className="block space-y-1 text-sm">
              Scan individual REF barcode (press Enter)
              <Input
                value={scan}
                onChange={(e) => setScan(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && scan.trim()) {
                    e.preventDefault();
                    reset();
                    setText((previous) => [previous, scan.trim()].filter(Boolean).join("\n"));
                    setScan("");
                  }
                }}
              />
            </label>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm text-muted-foreground">{refs.length.toLocaleString()} REF codes entered</span>
              <Button type="button" onClick={() => void validate()} disabled={invalidInput || busy}>
                Validate REF codes
              </Button>
            </div>
          </fieldset>
          {busy && (
            <p role="status" className="text-sm">
              Processing…
            </p>
          )}
          {error && (
            <p role="alert" className="rounded-md border border-destructive p-3 text-sm text-destructive">
              {error}
            </p>
          )}
          {posted && (
            <p role="status" className="rounded-md border p-3 text-sm">
              Completed: {posted.items.length} bales moved from {posted.sourceLocationName} to{" "}
              {posted.destinationLocationName}. Voucher {posted.voucherNumber}
            </p>
          )}
          {postedLost && (
            <div role="status" className="rounded-md border p-3 text-sm">
              {postedLost.items.length} bales marked LOST. Book inventory value retained. Record{" "}
              {postedLost.voucherNumber}
              <Button
                className="ml-2"
                size="sm"
                variant="outline"
                onClick={() => exportRows(postedLost.voucherNumber, postedLost.items)}
              >
                Excel
              </Button>
            </div>
          )}
          {preview && (
            <section className="space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <strong>
                  {preview.rows.length - invalidCount} ready · {invalidCount} rejected
                </strong>
                <Button variant="outline" onClick={() => exportRows("REF-validation", preview.rows)}>
                  Export validation
                </Button>
                {!!invalidCount && (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setText(
                        preview.rows
                          .filter((row) => !row.error)
                          .map((row) => row.reference)
                          .join("\n")
                      );
                      reset();
                    }}
                    disabled={busy}
                  >
                    Keep valid codes only
                  </Button>
                )}
                <Button
                  disabled={busy || invalidCount > 0 || !preview.rows.length}
                  onClick={() => void confirmTransfer()}
                >
                  {preview.kind === "lost" ? "Confirm mark as lost" : "Confirm transfer"}
                </Button>
              </div>
              <div className="max-h-80 overflow-auto rounded-md border">
                <table className="w-full text-left text-sm">
                  <thead className="sticky top-0 bg-muted">
                    <tr>
                      {[
                        "REF code",
                        "Article",
                        "Product",
                        "Kg",
                        ...(preview.kind === "lost" ? ["Last known location", "Status"] : []),
                        "Validation",
                      ].map((h) => (
                        <th className="p-2" key={h}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.slice(0, 500).map((row, i) => (
                      <tr key={i} className="border-t">
                        <td className="p-2">{row.reference}</td>
                        <td className="p-2">{row.articleCode}</td>
                        <td className="p-2">{row.productName}</td>
                        <td className="p-2">{row.weightKg}</td>
                        {preview.kind === "lost" && (
                          <>
                            <td className="p-2">{row.locationName}</td>
                            <td className="p-2">{row.status}</td>
                          </>
                        )}
                        <td className={"p-2 " + (row.error ? "text-destructive" : "text-green-600")}>
                          {row.error || "Ready"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {preview.rows.length > 500 && (
                <p className="text-sm text-muted-foreground">
                  Showing the first 500 codes. Export validation for the full list.
                </p>
              )}
            </section>
          )}
        </CardContent>
      </Card>
      {markLost ? (
        <FactoryLostBaleList companyId={companyId} exportRows={exportRows} />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Transfer history</CardTitle>
            <p className="text-sm text-muted-foreground">Latest 100 transfers and reversals</p>
          </CardHeader>
          <CardContent className="space-y-3">
            {history.isLoading && <p>Loading history…</p>}
            {history.isError && (
              <Button variant="outline" onClick={() => void history.refetch()}>
                Retry history
              </Button>
            )}
            {history.data?.length === 0 && <p className="text-muted-foreground text-sm">No REF transfers yet.</p>}
            {history.data?.map((item) => (
              <div key={item.voucherNumber} className="rounded-md border p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-medium">
                      {item.sourceLocationName} → {item.destinationLocationName}
                    </div>
                    <div className="text-xs text-muted-foreground break-all">
                      {item.businessDate} · {item.items.length} bales ·{" "}
                      {item.reversed ? "Reversed" : item.reversalOf ? "Reversal" : "Completed"} · {item.voucherNumber}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setExpanded(expanded === item.voucherNumber ? null : item.voucherNumber)}
                    >
                      Details
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => exportRows(item.voucherNumber, item.items)}>
                      Excel
                    </Button>
                    {!item.reversed && !item.reversalOf && (
                      <Button size="sm" variant="outline" disabled={busy} onClick={() => void reverseTransfer(item)}>
                        Reverse
                      </Button>
                    )}
                  </div>
                </div>
                {expanded === item.voucherNumber && (
                  <div className="space-y-2">
                    <p className="text-sm">
                      {item.createdBy} · {item.notes}
                    </p>
                    <div className="max-h-60 overflow-auto rounded border p-2 text-sm">
                      {item.items.map((row) => (
                        <div key={row.reference}>
                          {row.reference} · {row.articleCode} · {row.productName} · {row.weightKg} kg
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
