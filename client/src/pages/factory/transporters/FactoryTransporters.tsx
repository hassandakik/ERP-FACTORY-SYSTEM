import type { ClientErrorLike } from "@/lib/clientError";
import { useState, useEffect, useMemo } from "react";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useAdminOverride } from "@/hooks/use-admin-override";
import { queryClient } from "@/lib/queryClient";
import { apiRequest } from "@/lib/queryClient";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/PageHeader";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Plus, TruckIcon } from "lucide-react";
import { API, fmtUsd } from "./FactoryTransportersPaymentDialog";
import { TransporterStatement } from "./FactoryTransportersTransporterStatement";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { FactoryTransportersFilterTable } from "./FactoryTransportersFilterTable";
import {
  readFactoryTransporterDirectory,
  transporterFields,
  transporterKinds,
  transporterLabels,
  transporterValues,
  type TransporterDirectoryRow,
} from "./factoryTransporterFilterModel";

const tableColumns = defineLoadedTableColumns(
  transporterFields,
  transporterLabels,
  transporterKinds,
  transporterValues
);
const noRows: TransporterDirectoryRow[] = [];

// ─────────────────────────────────────────────────────────────
// ADD TRANSPORTER DIALOG
// ─────────────────────────────────────────────────────────────
function AddTransporterDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { wrapAdminAction, AdminDialog } = useAdminOverride();
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");

  const create = useMutation({
    mutationFn: () => apiRequest("POST", API, { name, phone, notes }),
    onSuccess: () => {
      toast({ title: "Transporter created" });
      void queryClient.invalidateQueries({ queryKey: [API] });
      setName("");
      setPhone("");
      setNotes("");
      onClose();
    },
    onError: (e: ClientErrorLike) => toast({ title: "Save failed", description: e.message, variant: "destructive" }),
  });

  return (
    <>
      <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Add Transporter</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Name *</Label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Transporter name"
                data-testid="input-transporter-name"
              />
            </div>
            <div>
              <Label>Phone</Label>
              <Input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+961 xx xxx xxx"
                data-testid="input-transporter-phone"
              />
            </div>
            <div>
              <Label>Notes</Label>
              <Textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                data-testid="input-transporter-notes"
              />
            </div>
            <p className="text-xs text-muted-foreground">
              A "Transporter Agent" ledger account will be created automatically.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button
              onClick={() => wrapAdminAction(() => create.mutate(), "Create Transporter")}
              disabled={!name || create.isPending}
              data-testid="button-create-transporter"
            >
              {create.isPending ? "Creating…" : "Create"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {AdminDialog}
    </>
  );
}

// ─────────────────────────────────────────────────────────────
// MAIN PAGE — list
// ─────────────────────────────────────────────────────────────
export default function FactoryTransporters() {
  const { selectedCompany } = useCompany();
  const { AdminDialog } = useAdminOverride();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const canAddTransporter = useExistingRecordChangeAccess().canCreate("POST", API);
  useEffect(() => {
    setSelectedId(null);
    setAddOpen(false);
  }, [selectedCompany?.id]);
  const {
    data: directoryResponse,
    isLoading,
    isError: transportersError,
    refetch: refetchTransporters,
  } = useQuery<unknown>({
    queryKey: companyQueryKey(API, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
  });

  const scopedRows = useMemo(
    () => readFactoryTransporterDirectory(directoryResponse, selectedCompany?.id),
    [directoryResponse, selectedCompany?.id]
  );
  const scopeError = directoryResponse !== undefined && scopedRows === null;
  const transporters = scopedRows ?? noRows;
  const headers = useLoadedTableColumnMenus(
    transporters,
    tableColumns,
    String(selectedCompany?.id),
    "factory-transporter-header"
  );

  if (selectedId !== null && transporters.some((row) => row.id === selectedId)) {
    return (
      <div className="min-w-0 p-2 sm:p-6">
        <TransporterStatement transporterId={selectedId} onBack={() => setSelectedId(null)} />
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-4 p-2 sm:p-6">
      {/* Header */}
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <TruckIcon className="h-6 w-6 text-warning-soft-foreground" />
          <div>
            <PageHeader title="Transporters" subtitle="Track charges and payments per transporter." />
          </div>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <RowsExportMenu
            title="Transporters"
            rows={headers.filteredRows}
            columns={transporterFields.map((field) => ({
              header: transporterLabels[field],
              value: (row: TransporterDirectoryRow) => row[field],
              type: transporterKinds[field] === "number" ? ("number" as const) : ("text" as const),
            }))}
            disabled={isLoading || transportersError || scopeError || headers.filteredRows.length === 0}
            resource="factory.accounting"
            data-testid="button-export-transporters"
          />
          {canAddTransporter && (
            <Button
              onClick={() => setAddOpen(true)}
              size="sm"
              className="min-h-11"
              data-testid="button-add-transporter"
            >
              <Plus className="h-4 w-4 me-1" /> Add Transporter
            </Button>
          )}
        </div>
      </div>

      {!isLoading && transporters.length > 0 && <TransporterDirectorySummary transporters={transporters} />}

      {headers.active && !scopeError && (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <p className="text-sm text-muted-foreground">
            Showing {headers.filteredRows.length} of {transporters.length} transporters
          </p>
          <Button type="button" variant="outline" size="sm" onClick={headers.clear}>
            Clear column filters
          </Button>
        </div>
      )}

      {/* Transporters list */}
      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-6 space-y-3">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : scopeError || (transportersError && transporters.length === 0) ? (
            <ErrorState
              onAction={() => void refetchTransporters()}
              actionLabel="Try again"
              className="rounded-none border-0"
            />
          ) : transporters.length === 0 ? (
            <EmptyState
              icon={TruckIcon}
              title="No transporters yet"
              description="Add your first transporter to start tracking charges and payments."
              className="rounded-none border-0"
            />
          ) : (
            <FactoryTransportersFilterTable
              rows={headers.filteredRows}
              renderFilter={headers.render}
              onSelect={setSelectedId}
            />
          )}
        </CardContent>
      </Card>

      <AddTransporterDialog open={addOpen} onClose={() => setAddOpen(false)} />
      {AdminDialog}
    </div>
  );
}

function TransporterDirectorySummary({ transporters }: { transporters: TransporterDirectoryRow[] }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-xs text-muted-foreground font-normal">TOTAL TRANSPORTERS</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="break-words text-xl font-semibold tabular-nums sm:text-2xl">{transporters.length}</div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-xs text-muted-foreground font-normal">TOTAL PAID</CardTitle>
        </CardHeader>
        <CardContent>
          <div
            className={`break-words text-xl font-semibold tabular-nums sm:text-2xl ${transporters.reduce((s, t) => s + t.totalPaid, 0) > 0 ? "text-success-soft-foreground" : ""}`}
          >
            {fmtUsd(transporters.reduce((s, t) => s + t.totalPaid, 0))}
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-xs text-muted-foreground font-normal">TOTAL OUTSTANDING</CardTitle>
        </CardHeader>
        <CardContent>
          <div
            className={`break-words text-xl font-semibold tabular-nums sm:text-2xl ${transporters.reduce((s, t) => s + t.outstanding, 0) > 0 ? "text-destructive-soft-foreground" : ""}`}
          >
            {fmtUsd(transporters.reduce((s, t) => s + t.outstanding, 0))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
