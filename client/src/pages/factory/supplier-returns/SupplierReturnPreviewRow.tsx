import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { money } from "./useFactorySupplierReturns";
import type { useFactorySupplierReturnsState } from "./useFactorySupplierReturnsState";

type SupplierReturnsState = ReturnType<typeof useFactorySupplierReturnsState>;
export type SupplierReturnRowContext = Pick<
  SupplierReturnsState,
  "addAllocation" | "busy" | "changeAllocation" | "combined" | "copy" | "receipt" | "removeAllocation"
>;
type Entry = SupplierReturnsState["combined"]["entries"][number];
type PreviewRow = SupplierReturnsState["preview"][number];
type Candidate = PreviewRow["candidates"][number];
type EntryLine = Entry["lines"][number];

function entryOverLimit(entry: Entry, combined: SupplierReturnsState["combined"]) {
  return entry.lines.some(
    ({ candidate }) =>
      candidate &&
      (combined.overSources.has(candidate.offloadItemId) ||
        combined.overStock.has(candidate.locationId + ":" + candidate.stockItemId))
  );
}

function containerChoices({
  sourceOptions,
  rowSupplier,
  entry,
  allocation,
  index,
}: {
  sourceOptions: Candidate[];
  rowSupplier: number | null | undefined;
  entry: Entry;
  allocation: EntryLine["allocation"];
  index: number;
}) {
  return sourceOptions.filter(
    (source) =>
      (rowSupplier == null || source.supplierId === rowSupplier || source.offloadItemId === allocation.offloadItemId) &&
      (!entry.lines.some((line, at) => at !== index && line.allocation.offloadItemId === source.offloadItemId) ||
        source.offloadItemId === allocation.offloadItemId)
  );
}

export function SupplierReturnPreviewRow({
  entry,
  row,
  ctx,
}: {
  entry: Entry;
  row: PreviewRow;
  ctx: SupplierReturnRowContext;
}) {
  const { addAllocation, busy, combined, copy, receipt } = ctx;
  const first = entry.lines.find((line) => line.candidate)?.candidate;
  const overLimit = entryOverLimit(entry, combined);
  const valid = entry.valid && !overLimit;
  const sourceOptions = row.candidates.filter(
    (x) => x.supplierCount === 1 && x.supplierId !== null && x.currencyCount === 1 && x.currency === "USD"
  );
  const rowSupplier = entry.lines.find((line) => line.candidate)?.candidate?.supplierId;
  return (
    <tr className="border-t align-top">
      <td className="p-2">{row.row}</td>
      <td className="p-2">
        <strong>{row.code}</strong>
        <div className="text-muted-foreground">{first?.name}</div>
      </td>
      <td className="p-2 font-mono">{row.quantity}</td>
      <td className="p-2 sm:min-w-80 space-y-2">
        {entry.lines.map((line, index) => (
          <AllocationLine
            key={index}
            line={line}
            index={index}
            row={row}
            options={containerChoices({ sourceOptions, rowSupplier, entry, allocation: line.allocation, index })}
            ctx={ctx}
          />
        ))}
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy || !!receipt || entry.lines.length >= sourceOptions.length}
          onClick={() => addAllocation(row.row)}
        >
          + {copy.addContainer}
        </Button>
        <div className="text-xs font-mono">
          {copy.allocatedLabel} {entry.allocatedQty} / {row.quantity} ·{copy.unallocatedLabel} {entry.unallocatedQty}
        </div>
      </td>
      <SourceFigureCells entry={entry} />
      <td className="p-2">
        <AllocationStatus valid={valid} overLimit={overLimit} entry={entry} row={row} copy={copy} />
      </td>
    </tr>
  );
}

function AllocationLine({
  line,
  index,
  row,
  options,
  ctx,
}: {
  line: EntryLine;
  index: number;
  row: PreviewRow;
  options: Candidate[];
  ctx: SupplierReturnRowContext;
}) {
  const { allocation, candidate } = line;
  const { busy, changeAllocation, copy, receipt, removeAllocation } = ctx;
  return (
    <div className="rounded border p-2 space-y-1">
      <div className="flex flex-wrap gap-1 items-center">
        <select
          aria-label={`${copy.allocationContainer} ${row.row} ${copy.allocation} ${index + 1}`}
          disabled={busy || !!receipt}
          className="flex-1 min-w-40 max-w-full rounded border bg-background px-2 py-1"
          value={allocation.offloadItemId || ""}
          onChange={(e) =>
            changeAllocation(row.row, index, {
              offloadItemId: Number(e.target.value) || 0,
            })
          }
        >
          <option value="">{copy.chooseContainer}</option>
          {options.map((source) => (
            <option key={source.offloadItemId} value={source.offloadItemId}>
              {source.containerNumber} ({copy.remainingLabel} {source.remainingQty})
            </option>
          ))}
        </select>
        <Input
          aria-label={`${copy.allocationQuantity} ${row.row} ${copy.allocation} ${index + 1}`}
          className="w-24 font-mono"
          inputMode="decimal"
          value={allocation.quantity}
          disabled={busy || !!receipt}
          onChange={(e) => changeAllocation(row.row, index, { quantity: e.target.value })}
        />
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={busy || !!receipt}
          onClick={() => removeAllocation(row.row, index)}
          aria-label={`${copy.removeAllocation} ${index + 1} ${copy.fromRow} ${row.row}`}
        >
          {copy.remove}
        </Button>
      </div>
      {candidate && (
        <div className="text-xs text-muted-foreground">
          {copy.offloadId} #{candidate.offloadId} · {candidate.supplierName} ·{copy.remainingLabel}{" "}
          {candidate.remainingQty} · {copy.stockLabel} {candidate.availableQty} ·{copy.purchaseLabel}{" "}
          {money(candidate.unitPurchaseCost)} / {copy.landedLabel} {money(candidate.unitLandedCost)} ·{" "}
          {copy.averagePerBale} {money(candidate.averageCost)}
        </div>
      )}
    </div>
  );
}

function SourceFigureCells({ entry }: { entry: Entry }) {
  return (
    <>
      <td className="p-2 font-mono">
        {entry.lines.map((line) => line.candidate?.originalQty ?? "—").join(" / ") || "—"}
      </td>
      <td className="p-2 font-mono">
        {entry.lines.map((line) => line.candidate?.returnedQty ?? "—").join(" / ") || "—"}
      </td>
      <td className="p-2 font-mono">
        {entry.lines.map((line) => line.candidate?.remainingQty ?? "—").join(" / ") || "—"}
      </td>
      <td className="p-2 font-mono">
        {entry.lines.map((line) => line.candidate?.availableQty ?? "—").join(" / ") || "—"}
      </td>
      <td className="p-2 font-mono">
        {entry.lines
          .map((line) =>
            line.candidate ? `${money(line.candidate.unitPurchaseCost)} / ${money(line.candidate.unitLandedCost)}` : "—"
          )
          .join("; ") || "—"}
      </td>
    </>
  );
}

function AllocationStatus({
  valid,
  overLimit,
  entry,
  row,
  copy,
}: {
  valid: boolean;
  overLimit: boolean;
  entry: Entry;
  row: PreviewRow;
  copy: SupplierReturnsState["copy"];
}) {
  return valid ? (
    <span className="text-success-soft-foreground inline-flex gap-1 items-center">
      <CheckCircle2 className="h-4 w-4" />
      {copy.ready}
    </span>
  ) : (
    <span className="text-warning-soft-foreground inline-flex gap-1 items-center">
      <AlertTriangle className="h-4 w-4" />
      {!row.candidates.length
        ? copy.notFound
        : overLimit
          ? copy.reviewQty
          : entry.lines.length === 0
            ? copy.selectContainer
            : copy.reviewQty}
    </span>
  );
}
