// Extracted from ./FactoryWorkersRosterPanelTableBodySection.tsx: one worker row of the roster table.
import { Info } from "lucide-react";
import { TableCell, TableRow } from "@/components/ui/table";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { PeopleRowActions, PersonNameCell, PersonStatusBadge } from "../people/PeopleRoster";
import type { useFactoryWorkersRosterPanelState } from "./useFactoryWorkersRosterPanelState";

type PanelState = ReturnType<typeof useFactoryWorkersRosterPanelState>;
type RosterWorker = PanelState["filteredWorkers"][number];
type WorkerDue = NonNullable<PanelState["amountDue"][number]>;

export function WorkerRosterSkeletonRow() {
  return (
    <TableRow>
      <TableCell className="ps-3 pe-1">
        <Skeleton className="h-4 w-5 mx-auto" />
      </TableCell>
      <TableCell>
        <div className="flex items-center gap-3">
          <Skeleton className="h-8 w-8 rounded-full shrink-0" />
          <Skeleton className="h-4 w-32" />
        </div>
      </TableCell>
      <TableCell>
        <Skeleton className="h-4 w-20" />
      </TableCell>
      <TableCell>
        <Skeleton className="h-4 w-16" />
      </TableCell>
      <TableCell>
        <Skeleton className="h-4 w-16" />
      </TableCell>
      <TableCell>
        <Skeleton className="h-4 w-14 ms-auto" />
      </TableCell>
      <TableCell></TableCell>
      <TableCell></TableCell>
      <TableCell></TableCell>
      <TableCell>
        <Skeleton className="h-5 w-12 rounded-full" />
      </TableCell>
      <TableCell></TableCell>
    </TableRow>
  );
}

const fmtDate = (s: string) =>
  new Date(s + "T00:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" });

function DueTodayBreakdown({ due }: { due: WorkerDue }) {
  const fmt = useDisplayUsdFormatter();
  return (
    <PopoverContent aria-label="Due Today" className="w-64 p-3 text-sm" align="end" side="left">
      <p className="font-semibold text-foreground mb-1">Due Today</p>
      <p className="text-[11px] text-muted-foreground mb-3 leading-relaxed">
        Period: {fmtDate(due.periodStart)} → {fmtDate(due.periodEnd)}
        {due.lastPaidThrough && <span className="block">Last paid through {fmtDate(due.lastPaidThrough)}</span>}
      </p>
      <div className="space-y-1.5">
        <div className="flex justify-between">
          <span className="text-muted-foreground">Base salary</span>
          <span className="font-mono">{fmt(due.base)}</span>
        </div>
        {due.transport > 0 && (
          <div className="flex justify-between">
            <span className="text-muted-foreground">Transport</span>
            <span className="font-mono">+{fmt(due.transport)}</span>
          </div>
        )}
        {due.attendanceRecorded && (
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>Paid days / absent days</span>
            <span className="font-mono">
              {due.presentDays} / {due.absenceDays}
            </span>
          </div>
        )}
        {due.pendingDeductions > 0 && (
          <div className="flex justify-between text-destructive-soft-foreground">
            <span>Other deductions</span>
            <span className="font-mono">−{fmt(due.pendingDeductions)}</span>
          </div>
        )}
        {due.advanceDeducted > 0 && (
          <div className="flex justify-between text-warning-soft-foreground">
            <span>Advance deducted</span>
            <span className="font-mono">−{fmt(due.advanceDeducted)}</span>
          </div>
        )}
        <div className="flex justify-between border-t pt-1.5 font-semibold">
          <span>Net due</span>
          <span className={`font-mono ${due.net > 0 ? "text-success-soft-foreground" : "text-muted-foreground"}`}>
            {fmt(due.net)}
          </span>
        </div>
      </div>
      <p className="text-[11px] text-muted-foreground/50 mt-2 leading-relaxed">
        {due.attendanceRecorded
          ? "Payroll attendance and deductions"
          : "Payroll default calculation (no attendance records)"}
      </p>
    </PopoverContent>
  );
}

function WorkerDueTodayValue({ due }: { due: PanelState["amountDue"][number] }) {
  const fmt = useDisplayUsdFormatter();
  if (!due) return <span className="text-muted-foreground/40">—</span>;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          className={[
            "flex items-center gap-1 ms-auto rounded-sm px-1.5 py-0.5 transition-colors",
            "hover:bg-muted/60 cursor-pointer select-none",
            due.net > 0 ? "text-success-soft-foreground" : "text-muted-foreground/50",
          ].join(" ")}
        >
          {due.net !== 0 ? fmt(due.net) : "Paid up"}
          <Info className="h-3 w-3 opacity-50 shrink-0" />
        </button>
      </PopoverTrigger>
      <DueTodayBreakdown due={due} />
    </Popover>
  );
}

function WorkerDocsDot({ worker, docCount }: { worker: RosterWorker; docCount: number | undefined }) {
  return (
    <span
      className={`absolute bottom-0 end-0 h-2 w-2 rounded-full border-2 border-background ${(docCount ?? 0) > 0 ? "bg-emerald-500" : "bg-red-400"}`}
      title={(docCount ?? 0) > 0 ? `${docCount} document(s) uploaded` : "No documents uploaded"}
      data-testid={`dot-docs-${worker.id}`}
    />
  );
}

function WorkerProfileCells({ worker }: { worker: RosterWorker }) {
  return (
    <>
      <TableCell className="py-3 text-sm text-muted-foreground truncate">
        {worker.position || <span className="text-muted-foreground/40">—</span>}
      </TableCell>
      <TableCell className="py-3 text-sm text-muted-foreground truncate">
        {worker.nationality ? <span>{worker.nationality}</span> : <span className="text-muted-foreground/40">—</span>}
      </TableCell>
      <TableCell className="py-3 text-sm text-muted-foreground truncate">
        {worker.city || worker.country ? (
          <span>{worker.city || worker.country}</span>
        ) : (
          <span className="text-muted-foreground/40">—</span>
        )}
      </TableCell>
    </>
  );
}

function WorkerPayCells({ worker }: { worker: RosterWorker }) {
  const formatUsd = useDisplayUsdFormatter();
  return (
    <>
      <TableCell className="py-3 text-end font-mono text-sm tabular-nums text-muted-foreground">
        {worker.baseSalary ? (
          formatUsd(parseFloat(worker.baseSalary), 0, 3)
        ) : (
          <span className="text-muted-foreground/40">—</span>
        )}
      </TableCell>
      <TableCell className="py-3 text-end font-mono text-sm tabular-nums text-muted-foreground">
        {parseFloat(worker.transportAllowance || "0") > 0 ? (
          formatUsd(parseFloat(worker.transportAllowance || "0"), 0, 3)
        ) : (
          <span className="text-muted-foreground/40">—</span>
        )}
      </TableCell>
      <TableCell className="py-3 text-end font-mono text-sm">
        {parseFloat(worker.pendingAdvanceBalance || "0") > 0 ? (
          <span className="text-warning-soft-foreground">
            {formatUsd(parseFloat(worker.pendingAdvanceBalance || "0"), 0, 3)}
          </span>
        ) : (
          <span className="text-muted-foreground/40">—</span>
        )}
      </TableCell>
    </>
  );
}

export function WorkerRosterRow({
  worker,
  idx,
  amountDue,
  canChangeExistingRecords,
  docCounts,
  openEdit,
  openEndContract,
  reactivateMutation,
  setLocation,
}: Pick<
  PanelState,
  | "amountDue"
  | "canChangeExistingRecords"
  | "docCounts"
  | "openEdit"
  | "openEndContract"
  | "reactivateMutation"
  | "setLocation"
> & { worker: RosterWorker; idx: number }) {
  return (
    <TableRow
      className="group cursor-pointer transition-colors hover:bg-primary/5"
      onClick={() => setLocation(`/factory/workers/${worker.id}`)}
      data-testid={`row-worker-${worker.id}`}
    >
      <TableCell className="py-3 ps-3 pe-1 text-center text-xs text-muted-foreground font-mono tabular-nums">
        {idx + 1}
      </TableCell>
      <TableCell className="py-3">
        <PersonNameCell
          name={worker.fullName}
          code={worker.employeeCode}
          photoUrl={worker.photoUrl}
          testIdSuffix={worker.id}
          badge={<WorkerDocsDot worker={worker} docCount={docCounts[worker.id]} />}
        />
      </TableCell>
      <WorkerProfileCells worker={worker} />
      <WorkerPayCells worker={worker} />

      {/* ── Due Today ─────────────────────────────────── */}
      <TableCell className="py-3 text-end font-mono text-sm" onClick={(e) => e.stopPropagation()}>
        <WorkerDueTodayValue due={amountDue[worker.id]} />
      </TableCell>

      <TableCell className="py-3">
        <PersonStatusBadge active={worker.active} data-testid={`badge-status-${worker.id}`} />
      </TableCell>
      <TableCell className="py-3">
        {canChangeExistingRecords && (
          <PeopleRowActions
            active={worker.active}
            onEdit={() => openEdit(worker)}
            onEndContract={() => openEndContract(worker)}
            onReactivate={() => reactivateMutation.mutate(worker.id)}
            reactivating={reactivateMutation.isPending}
            testIdSuffix={{
              edit: `button-edit-worker-${worker.id}`,
              end: `button-end-contract-${worker.id}`,
              reactivate: `button-reactivate-${worker.id}`,
            }}
          />
        )}
      </TableCell>
    </TableRow>
  );
}
