import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PeriodFilter, type PeriodFilterValue } from "@/components/ui/period-filter";
import { SearchField } from "@/components/ui/search-field";
import { MobileFilters } from "@/components/ui/mobile-filters";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatusBadge } from "@/components/StatusBadge";
import { PaginationBar } from "@/components/PaginationBar";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiRequest, getAppDate } from "@/lib/queryClient";
import { formatCount, formatQuantity } from "@/lib/formatNumber";
import { companyQueryKey } from "@/lib/companyQueryScope";
import FactoryRefSacPanel from "./FactoryRefSacPanel";
import { invalidateRefSacReports } from "./invalidateRefSacReports";
import {
  masterBaleCreateBody,
  masterBaleEditBody,
  type MasterBaleOptions,
  type MasterBalePage,
  type MasterBaleRow,
} from "@shared/factoryMasterBaleContracts";

const endpoint = "/api/factory/master-bales";
const PAGE_SIZE = 50; // The Master Bale endpoint returns up to 50 rows per page.
const allPeriod: PeriodFilterValue = { fromDate: "", toDate: "", preset: "all_time" };
const initialForm = () => ({
  productId: "",
  locationId: "",
  originalWeightKg: "",
  businessDate: getAppDate(),
  notes: "",
});

export default function FactoryMasterBales({ companyId }: { companyId: number }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState(initialForm);
  const [editing, setEditing] = useState<MasterBaleRow | null>(null);
  const [selectedMaster, setSelectedMaster] = useState<MasterBaleRow | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [product, setProduct] = useState("");
  const [location, setLocation] = useState("");
  const [period, setPeriod] = useState(allPeriod);
  const { fromDate: from, toDate: to } = period;
  const [page, setPage] = useState(1);
  const invalidDates = !!from && !!to && from > to;
  const query = new URLSearchParams({ expectedCompanyId: String(companyId), page: String(page) });
  if (search.trim()) query.set("search", search.trim());
  if (product) query.set("productId", product);
  if (location) query.set("locationId", location);
  if (from) query.set("from", from);
  if (to) query.set("to", to);
  const options = useQuery<MasterBaleOptions>({
    queryKey: companyQueryKey(endpoint + "/options", companyId),
    queryFn: async () => (await apiRequest("GET", endpoint + "/options?expectedCompanyId=" + companyId)).json(),
  });
  const list = useQuery<MasterBalePage>({
    queryKey: companyQueryKey(endpoint, companyId, query.toString()),
    queryFn: async () => (await apiRequest("GET", endpoint + "?" + query.toString())).json(),
    enabled: !invalidDates,
  });
  const canManage = options.data?.canManage === true;
  const mutation = useMutation({
    mutationFn: async () => {
      const metadata = { expectedCompanyId: companyId, businessDate: form.businessDate, notes: form.notes };
      if (editing) {
        const body = masterBaleEditBody.parse(metadata);
        return (await apiRequest("PATCH", endpoint + "/" + editing.id, body)).json() as Promise<{
          referenceNumber: string;
        }>;
      }
      const body = masterBaleCreateBody.parse({
        ...metadata,
        productId: Number(form.productId),
        locationId: Number(form.locationId),
        originalWeightKg: form.originalWeightKg,
      });
      return (await apiRequest("POST", endpoint, body)).json() as Promise<{ referenceNumber: string }>;
    },
    onSuccess: async (result) => {
      setMessage((editing ? "Updated " : "Created ") + result.referenceNumber);
      setForm(initialForm());
      setEditing(null);
      setFormOpen(false);
      setPage(1);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: companyQueryKey(endpoint, companyId) }),
        invalidateRefSacReports(),
      ]);
    },
    onError: (error) => setMessage(error instanceof Error ? error.message : "Master bale could not be saved."),
  });
  const changeFilter = (setter: (value: string) => void, value: string) => {
    setter(value);
    setPage(1);
  };
  const changePeriod = (value: PeriodFilterValue) => {
    setPeriod(value);
    setPage(1);
  };
  const clearFilters = () => {
    setSearch("");
    setProduct("");
    setLocation("");
    changePeriod(allPeriod);
  };
  const change = (field: keyof typeof form, value: string) => setForm((old) => ({ ...old, [field]: value }));
  const startCreate = () => {
    setEditing(null);
    setForm(initialForm());
    setMessage("");
    setFormOpen(true);
  };
  const startEdit = (row: MasterBaleRow) => {
    setEditing(row);
    setForm({
      productId: String(row.productId),
      locationId: String(row.locationId),
      originalWeightKg: row.originalWeightKg,
      businessDate: row.businessDate,
      notes: row.notes ?? "",
    });
    setMessage("");
    setFormOpen(true);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (canManage && !mutation.isPending) mutation.mutate();
  };
  if (selectedMaster) {
    return (
      <FactoryRefSacPanel
        key={selectedMaster.id}
        companyId={companyId}
        master={selectedMaster}
        canManage={canManage}
        onClose={() => {
          setSelectedMaster(null);
          void list.refetch();
        }}
      />
    );
  }
  const searchFilter = (
    <div className="space-y-1">
      <Label htmlFor="master-search">Search</Label>
      <SearchField
        id="master-search"
        aria-label="Search"
        placeholder="Reference or product"
        maxLength={120}
        value={search}
        onValueChange={(value) => changeFilter(setSearch, value)}
      />
    </div>
  );
  return (
    <section className="space-y-4 p-4 sm:p-6" data-testid="factory-master-bales">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Master Bales &amp; REF SACs</h2>
          <p className="text-sm text-muted-foreground">
            Independent stock. Creating a master bale does not deduct raw materials.
          </p>
        </div>
        {canManage && (
          <Button className="min-h-11" onClick={startCreate} disabled={mutation.isPending}>
            Add Master Bale
          </Button>
        )}
      </div>
      {options.isError && (
        <ErrorState
          title="Could not load factory products and locations"
          description={options.data ? "Showing the last loaded filter options." : options.error?.message}
          actionLabel="Retry"
          onAction={() => void options.refetch()}
          actionPending={options.isFetching}
        />
      )}
      {message && (
        <p role={mutation.isError ? "alert" : "status"} className="rounded-md border p-3 text-sm break-words">
          {message}
        </p>
      )}
      {formOpen && canManage && (
        <form onSubmit={submit} className="space-y-3 rounded-lg border bg-card p-4">
          <h3 className="font-semibold">{editing ? "Edit " + editing.referenceNumber : "Add Master Bale"}</h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1">
              <Label htmlFor="master-bale-product">Product</Label>
              {editing ? (
                <Input id="master-bale-product" readOnly value={editing.productName} />
              ) : (
                <Select required value={form.productId} onValueChange={(value) => change("productId", value)}>
                  <SelectTrigger id="master-bale-product" className="min-h-11 w-full text-base">
                    <SelectValue placeholder="Select product" />
                  </SelectTrigger>
                  <SelectContent>
                    {options.data?.products.map((p) => (
                      <SelectItem key={p.id} value={String(p.id)}>
                        {p.code} — {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
            <div className="space-y-1">
              <Label htmlFor="master-bale-location">Location</Label>
              {editing ? (
                <Input id="master-bale-location" readOnly value={editing.locationName} />
              ) : (
                <Select required value={form.locationId} onValueChange={(value) => change("locationId", value)}>
                  <SelectTrigger id="master-bale-location" className="min-h-11 w-full text-base">
                    <SelectValue placeholder="Select location" />
                  </SelectTrigger>
                  <SelectContent>
                    {options.data?.locations.map((l) => (
                      <SelectItem key={l.id} value={String(l.id)}>
                        {l.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
            <div className="space-y-1">
              <Label htmlFor="master-bale-weight">Weight (kg)</Label>
              <Input
                id="master-bale-weight"
                className="h-11 text-base"
                required
                inputMode="decimal"
                readOnly={!!editing}
                value={form.originalWeightKg}
                onChange={(e) => change("originalWeightKg", e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="master-bale-date">Date</Label>
              <Input
                id="master-bale-date"
                className="h-11 text-base"
                required
                type="date"
                value={form.businessDate}
                onChange={(e) => change("businessDate", e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="master-bale-notes">Notes (optional)</Label>
            <Input
              id="master-bale-notes"
              maxLength={1000}
              value={form.notes}
              onChange={(e) => change("notes", e.target.value)}
            />
          </div>
          {editing && (
            <p className="text-xs text-muted-foreground">
              Product, location and original weight are locked to preserve stock integrity.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button className="min-h-11" type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? "Saving…" : editing ? "Update" : "Save"}
            </Button>
            <Button
              className="min-h-11"
              type="button"
              variant="outline"
              disabled={mutation.isPending}
              onClick={() => {
                setFormOpen(false);
                setEditing(null);
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}
      <MobileFilters
        label="Master bale filters"
        quick={searchFilter}
        activeCount={[product, location, from || to].filter(Boolean).length}
        canClear={Boolean(search || product || location || from || to)}
        onClear={clearFilters}
        data-testid="master-bales-filters"
      >
        {(layout) => (
          <div className="grid items-end gap-3 rounded-lg border p-3 sm:grid-cols-2 xl:grid-cols-5">
            {layout === "inline" && searchFilter}
            <div className="space-y-1">
              <Label htmlFor="master-filter-product">Product</Label>
              <Select
                value={product || "all"}
                onValueChange={(value) => changeFilter(setProduct, value === "all" ? "" : value)}
              >
                <SelectTrigger id="master-filter-product" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All products</SelectItem>
                  {options.data?.products.map((p) => (
                    <SelectItem key={p.id} value={String(p.id)}>
                      {p.code} — {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="master-filter-location">Location</Label>
              <Select
                value={location || "all"}
                onValueChange={(value) => changeFilter(setLocation, value === "all" ? "" : value)}
              >
                <SelectTrigger id="master-filter-location" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All locations</SelectItem>
                  {options.data?.locations.map((l) => (
                    <SelectItem key={l.id} value={String(l.id)}>
                      {l.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <span className="text-sm font-medium">Period</span>
              <PeriodFilter value={period} onChange={changePeriod} />
            </div>
            {layout === "inline" && (
              <Button
                variant="outline"
                className="min-h-11 justify-self-start sm:min-h-9"
                disabled={!search && !product && !location && !from && !to}
                onClick={clearFilters}
              >
                Clear filters
              </Button>
            )}
          </div>
        )}
      </MobileFilters>
      {invalidDates && <p role="alert">From date must be before or equal to To date.</p>}
      {!invalidDates && list.isPending && <LoadingState title="Loading master bales…" />}
      {!invalidDates && list.isError && (
        <ErrorState
          title="Could not load master bales"
          description={list.data ? "Showing the last loaded master bales." : list.error?.message}
          actionLabel="Retry"
          onAction={() => void list.refetch()}
          actionPending={list.isFetching}
        />
      )}
      {!invalidDates && list.data && (list.isSuccess || list.data.rows.length > 0) && (
        <>
          <Table mobileLayout="cards" data-mobile-card-density="compact" scrollLabel="Master bale inventory">
            <TableHeader>
              <TableRow>
                <TableHead>Reference</TableHead>
                <TableHead>Product</TableHead>
                <TableHead>Location</TableHead>
                <TableHead>Date</TableHead>
                <TableHead className="text-right">Original kg</TableHead>
                <TableHead className="text-right">Allocated kg</TableHead>
                <TableHead className="text-right">Remaining kg</TableHead>
                <TableHead className="text-right">Sacks</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Notes</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.data.rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="font-medium">{row.referenceNumber}</TableCell>
                  <TableCell>
                    {row.productName}
                    <span className="block text-xs text-muted-foreground">{row.productCode}</span>
                  </TableCell>
                  <TableCell>{row.locationName}</TableCell>
                  <TableCell>{row.businessDate}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatQuantity(row.originalWeightKg, 3, 3)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatQuantity(row.allocatedWeightKg, 3, 3)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums font-semibold">
                    {formatQuantity(row.remainingWeightKg, 3, 3)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{formatCount(row.sackCount)}</TableCell>
                  <TableCell>
                    {Number(row.remainingWeightKg) === 0 ? (
                      <StatusBadge status="completed" label="Fully allocated" />
                    ) : Number(row.allocatedWeightKg) > 0 ? (
                      <StatusBadge status="in_progress" label="In progress" />
                    ) : (
                      <StatusBadge status="available" />
                    )}
                  </TableCell>
                  <TableCell className="max-w-56 whitespace-normal break-words">{row.notes || "—"}</TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-2">
                      <Button className="min-h-11" disabled={mutation.isPending} onClick={() => setSelectedMaster(row)}>
                        REF SACs
                      </Button>
                      {canManage && (
                        <Button
                          variant="outline"
                          className="min-h-11"
                          disabled={mutation.isPending}
                          onClick={() => startEdit(row)}
                        >
                          Edit details
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {list.data.rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={11}>
                    <EmptyState title="No master bales found." />
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
          <PaginationBar
            page={page}
            pageSize={PAGE_SIZE}
            pageItemCount={list.data.rows.length}
            hasMore={list.data.hasMore}
            isPending={list.isFetching}
            noun="master bales"
            onPageChange={setPage}
          />
        </>
      )}
    </section>
  );
}
