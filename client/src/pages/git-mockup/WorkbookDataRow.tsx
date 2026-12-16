// Extracted from ./WorkbookBlock.tsx
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { CheckCircle2, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { fmtD, parseNum, getRealRowBg } from "./helpers";
import type { EnrichedContainerApi } from "./types";

export function WorkbookDataRow({ r }: { r: EnrichedContainerApi }) {
  const formatUsd = useDisplayUsdFormatter();
  return (
    <tr
      className={cn("border-b border-border/40 transition-colors last:border-b-0 hover:bg-chart-4/10", getRealRowBg(r))}
    >
      <ShipmentDetails r={r} />
      <td className={cn("py-0.5 px-2", r.isOverdue ? "text-destructive-soft-foreground font-bold" : "")}>
        {fmtD(r.maxOffloadDate)}
        {r.daysDelayed ? <span className="ms-1 text-[11px]">+{r.daysDelayed}d</span> : null}
      </td>
      <td className="py-0.5 px-2 text-center">
        {r.docReceived ? (
          <CheckCircle2 className="h-3.5 w-3.5 text-success-soft-foreground mx-auto" />
        ) : (
          <XCircle className="h-3.5 w-3.5 text-destructive-soft-foreground mx-auto" />
        )}
      </td>
      <td className="py-0.5 px-2 whitespace-normal break-words">{r.transporter ?? "—"}</td>
      <td className="py-0.5 px-2">{parseNum(r.transportFee) > 0 ? formatUsd(parseNum(r.transportFee), 0) : "—"}</td>
      <td className="py-0.5 px-2 whitespace-normal break-words">{r.agent ?? "—"}</td>
      <td className="py-0.5 px-2">{parseNum(r.dutyFee) > 0 ? formatUsd(parseNum(r.dutyFee), 0) : "—"}</td>
      <td
        className="py-0.5 px-2 max-w-40 truncate text-muted-foreground italic"
        title={r.trackingDescription ?? undefined}
      >
        {r.trackingDescription ?? "—"}
      </td>
    </tr>
  );
}

function ShipmentDetails({ r }: { r: EnrichedContainerApi }) {
  const formatUsd = useDisplayUsdFormatter();
  return (
    <>
      <td className="py-0.5 px-2 font-mono font-bold">{r.containerNumber}</td>
      <td className="py-0.5 px-2 whitespace-normal break-words">{r.supplierCode ?? "—"}</td>
      <td className="py-0.5 px-2 font-semibold">{formatUsd(parseNum(r.grandTotal), 2)}</td>
      <td className="py-0.5 px-2">{fmtD(r.eta)}</td>
      <td className="py-0.5 px-2 font-mono">{r.numberPlate ?? "—"}</td>
      <td className="py-0.5 px-2 whitespace-normal break-words">{r.trackingLocation ?? "—"}</td>
      <td className="py-0.5 px-2">{fmtD(r.borderDate)}</td>
    </>
  );
}
