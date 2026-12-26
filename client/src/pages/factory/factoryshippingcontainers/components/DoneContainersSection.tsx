import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { formatTrackingDay } from "@/lib/format/dates";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/page-state";
import { ActionsHead } from "./ActionsHead";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ChevronDown, ChevronRight, Eye, RotateCcw, Trash2 } from "lucide-react";

import type { ShippingRow } from "../types";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { completedShippingColumns } from "../shippingColumnRules";

interface DoneContainersSectionProps {
  expanded: boolean;
  onToggleExpanded: () => void;
  done: ShippingRow[];
  completeRows?: readonly ShippingRow[];
  loading?: boolean;
  loadError?: boolean;
  doneTotal: number;
  doneTotalPages: number;
  donePage: number;
  onDonePage: (update: (page: number) => number) => void;
  restorePending: boolean;
  onView: (id: number) => void;
  onRestore: (id: number) => void;
  onDelete: (id: number) => void;
}

/** Collapsible "Done / Hidden Containers" list with its own server-side pagination. */
const deleteDoneButton = (id: number) => ({ "aria-label": "Delete", "data-testid": `button-delete-done-${id}` });

export function DoneContainersSection(props: DoneContainersSectionProps) {
  const { loading = false, loadError = false } = props;
  const selectedCompany = useOptionalCompany()?.selectedCompany;
  const rules = useToolbarColumnRules(
    props.expanded && !loading && props.completeRows ? props.completeRows : [],
    completedShippingColumns,
    JSON.stringify([selectedCompany?.id, selectedCompany?.role, !!props.completeRows]),
    "shipping-done",
    "Completed container filters",
    () => props.onDonePage(() => 1)
  );
  const total = props.completeRows ? rules.filteredRows.length : props.doneTotal;
  const pages = props.completeRows ? Math.max(1, Math.ceil(total / 100)) : props.doneTotalPages;
  const page = Math.min(props.donePage, Math.max(1, pages));
  const shown = props.completeRows ? rules.filteredRows.slice((page - 1) * 100, page * 100) : props.done;
  function renderCompletedContainers() {
    return (
      props.expanded &&
      (loading ? (
        <p className="p-4 text-sm text-muted-foreground">Loading completed containers…</p>
      ) : loadError ? (
        <p role="alert" className="p-4 text-sm text-destructive">
          Completed containers could not be loaded.
          <ErrorHelpButton />
        </p>
      ) : shown.length === 0 ? (
        <EmptyState
          title={rules.active ? "No completed containers match the filters." : "No done containers yet."}
          className="min-h-0 rounded-none border-0 px-4 py-6"
        />
      ) : (
        <div>
          <div className="overflow-x-auto">
            <Table mobileLayout="cards" data-mobile-card-density="compact" className="text-xs">
              {renderTableHeader()}
              <TableBody>
                {shown.map((r) => (
                  <TableRow key={r.id} className="opacity-70" data-testid={`row-done-${r.id}`}>
                    <TableCell className="font-mono">{r.invoiceNumber}</TableCell>
                    <TableCell>{r.clientName || "—"}</TableCell>
                    <TableCell className="font-mono">{r.containerNumber || "—"}</TableCell>
                    <TableCell>{r.destination || "—"}</TableCell>
                    <TableCell className="whitespace-nowrap">{formatTrackingDay(r.doneAt)}</TableCell>
                    {renderTableCell(r)}
                    <TableCell>{r.doneBy || "—"}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => props.onView(r.id)}
                          data-testid={`button-view-done-${r.id}`}
                        >
                          <Eye className="h-3.5 w-3.5 me-1" /> View
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={props.restorePending}
                          onClick={() => props.onRestore(r.id)}
                          data-testid={`button-restore-${r.id}`}
                        >
                          <RotateCcw className="h-3.5 w-3.5 me-1" /> Restore
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => props.onDelete(r.id)}
                          {...deleteDoneButton(r.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-destructive" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          {pages > 1 && (
            <div className="flex items-center justify-between border-t px-4 py-2 text-xs text-muted-foreground">
              <span>
                Page {page} of {pages} · {total} completed containers
              </span>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page <= 1}
                  onClick={() => props.onDonePage(() => Math.max(1, page - 1))}
                  data-testid="button-done-prev-page"
                >
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page >= pages}
                  onClick={() => props.onDonePage(() => Math.min(pages, page + 1))}
                  data-testid="button-done-next-page"
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </div>
      ))
    );
  }
  return (
    <div className="shipping-subsection">
      <button
        className="shipping-done-toggle w-full flex items-center justify-between px-4 py-3 text-sm font-medium"
        onClick={props.onToggleExpanded}
        data-testid="button-toggle-done"
      >
        <span className="flex items-center gap-2">
          {props.expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />}
          Done / Hidden Containers
          <Badge variant="outline" className="text-xs">
            {props.doneTotal}
          </Badge>
        </span>
        <span className="text-xs">Collapse to keep workspace clean</span>
      </button>

      {props.expanded && !loading && !props.completeRows && !loadError && (
        <p className="px-4 py-2 text-xs text-muted-foreground">
          Full history not confirmed; using server pages without column filters.
        </p>
      )}
      {props.expanded && rules.controls}
      {renderCompletedContainers()}
    </div>
  );
}

function renderTableCell(r: ShippingRow) {
  return (
    <TableCell className="whitespace-nowrap">
      {r.whatsappSentAt ? (
        <span className="text-success-soft-foreground">{formatTrackingDay(r.whatsappSentAt)}</span>
      ) : (
        <span className="text-muted-foreground italic">—</span>
      )}
    </TableCell>
  );
}

function renderTableHeader() {
  return (
    <TableHeader>
      <TableRow>
        <TableHead className="text-xs">Invoice #</TableHead>
        <TableHead className="text-xs">Client</TableHead>
        <TableHead className="text-xs">Container #</TableHead>
        <TableHead className="text-xs">Destination</TableHead>
        <TableHead className="text-xs">Done Date</TableHead>
        <TableHead className="text-xs">WA Sent</TableHead>
        <TableHead className="text-xs">Done By</TableHead>
        <ActionsHead className="w-28" />
      </TableRow>
    </TableHeader>
  );
}
