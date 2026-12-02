import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiRequest, getAppDate } from "@/lib/queryClient";
import { companyQueryKey } from "@/lib/companyQueryScope";
import FactoryRefSacPanel from "./FactoryRefSacPanel";
import { invalidateRefSacReports } from "./invalidateRefSacReports";
import { masterBaleCreateBody, masterBaleEditBody, type MasterBaleOptions, type MasterBalePage, type MasterBaleRow } from "@shared/factoryMasterBaleContracts";

const endpoint = "/api/factory/master-bales";
const selectClass = "h-11 w-full rounded-md border border-input bg-background px-3 text-base";
const initialForm = () => ({ productId: "", locationId: "", originalWeightKg: "", businessDate: getAppDate(), notes: "" });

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
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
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
        return (await apiRequest("PATCH", endpoint + "/" + editing.id, body)).json() as Promise<{ referenceNumber: string }>;
      }
      const body = masterBaleCreateBody.parse({
        ...metadata, productId: Number(form.productId), locationId: Number(form.locationId), originalWeightKg: form.originalWeightKg,
      });
      return (await apiRequest("POST", endpoint, body)).json() as Promise<{ referenceNumber: string }>;
    },
    onSuccess: async (result) => {
      setMessage((editing ? "Updated " : "Created ") + result.referenceNumber);
      setForm(initialForm());
      setEditing(null);
      setFormOpen(false);
      setPage(1);
      await Promise.all([queryClient.invalidateQueries({ queryKey: companyQueryKey(endpoint, companyId) }),invalidateRefSacReports()]);
    },
    onError: (error) => setMessage(error instanceof Error ? error.message : "Master bale could not be saved."),
  });
  const changeFilter = (setter: (value: string) => void, value: string) => {
    setter(value);
    setPage(1);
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
    setForm({ productId: String(row.productId), locationId: String(row.locationId),
      originalWeightKg: row.originalWeightKg, businessDate: row.businessDate, notes: row.notes ?? "" });
    setMessage("");
    setFormOpen(true);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (canManage && !mutation.isPending) mutation.mutate();
  };
  if (selectedMaster) {
    return <FactoryRefSacPanel key={selectedMaster.id} companyId={companyId} master={selectedMaster} canManage={canManage} onClose={() => { setSelectedMaster(null); void list.refetch(); }} />;
  }
  return (
    <section className="space-y-4 p-4 sm:p-6" data-testid="factory-master-bales">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Master Bales &amp; REF SACs</h2>
          <p className="text-sm text-muted-foreground">Independent stock. Creating a master bale does not deduct raw materials.</p>
        </div>
        {canManage && <Button className="min-h-11" onClick={startCreate} disabled={mutation.isPending}>Create master bale</Button>}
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
      {message && <p role={mutation.isError ? "alert" : "status"} className="rounded-md border p-3 text-sm break-words">{message}</p>}
      {formOpen && canManage && (
        <form onSubmit={submit} className="space-y-3 rounded-lg border bg-card p-4">
          <h3 className="font-semibold">{editing ? "Edit " + editing.referenceNumber : "New master bale"}</h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1">
              <Label htmlFor="master-bale-product">Product</Label>
              {editing ? <Input id="master-bale-product" readOnly value={editing.productName} /> : (
                <select id="master-bale-product" className={selectClass} required value={form.productId} onChange={(e) => change("productId", e.target.value)}>
                  <option value="">Select product</option>
                  {options.data?.products.map((p) => <option key={p.id} value={p.id}>{p.code} — {p.name}</option>)}
                </select>
              )}
            </div>
            <div className="space-y-1">
              <Label htmlFor="master-bale-location">Location</Label>
              {editing ? <Input id="master-bale-location" readOnly value={editing.locationName} /> : (
                <select id="master-bale-location" className={selectClass} required value={form.locationId} onChange={(e) => change("locationId", e.target.value)}>
                  <option value="">Select location</option>
                  {options.data?.locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
              )}
            </div>
            <div className="space-y-1">
              <Label htmlFor="master-bale-weight">Weight (kg)</Label>
              <Input id="master-bale-weight" className="h-11 text-base" required inputMode="decimal" readOnly={!!editing} value={form.originalWeightKg} onChange={(e) => change("originalWeightKg", e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="master-bale-date">Date</Label>
              <Input id="master-bale-date" className="h-11 text-base" required type="date" value={form.businessDate} onChange={(e) => change("businessDate", e.target.value)} />
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="master-bale-notes">Notes (optional)</Label>
            <Input id="master-bale-notes" maxLength={1000} value={form.notes} onChange={(e) => change("notes", e.target.value)} />
          </div>
          {editing && <p className="text-xs text-muted-foreground">Product, location and original weight are locked to preserve stock integrity.</p>}
          <div className="flex flex-wrap gap-2">
            <Button className="min-h-11" type="submit" disabled={mutation.isPending}>{mutation.isPending ? "Saving…" : editing ? "Save changes" : "Create bale"}</Button>
            <Button className="min-h-11" type="button" variant="outline" disabled={mutation.isPending} onClick={() => { setFormOpen(false); setEditing(null); }}>Cancel</Button>
          </div>
        </form>
      )}
      <div className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="space-y-1"><Label htmlFor="master-search">Search</Label><Input id="master-search" className="h-11 text-base" placeholder="Reference or product" maxLength={120} value={search} onChange={(e) => changeFilter(setSearch, e.target.value)} /></div>
        <div className="space-y-1"><Label htmlFor="master-filter-product">Product</Label><select id="master-filter-product" className={selectClass} value={product} onChange={(e) => changeFilter(setProduct, e.target.value)}><option value="">All products</option>{options.data?.products.map((p) => <option key={p.id} value={p.id}>{p.code} — {p.name}</option>)}</select></div>
        <div className="space-y-1"><Label htmlFor="master-filter-location">Location</Label><select id="master-filter-location" className={selectClass} value={location} onChange={(e) => changeFilter(setLocation, e.target.value)}><option value="">All locations</option>{options.data?.locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></div>
        <div className="space-y-1"><Label htmlFor="master-from">From</Label><Input id="master-from" className="h-11 text-base" type="date" value={from} onChange={(e) => changeFilter(setFrom, e.target.value)} /></div>
        <div className="space-y-1"><Label htmlFor="master-to">To</Label><Input id="master-to" className="h-11 text-base" type="date" value={to} onChange={(e) => changeFilter(setTo, e.target.value)} /></div>
      </div>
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
          <Table mobileLayout="cards" scrollLabel="Master bale inventory">
            <TableHeader><TableRow>{["Reference", "Product", "Location", "Date", "Original kg", "Allocated kg", "Remaining kg", "Sacks", "Status", "Notes", "Actions"].map((header) => <TableHead key={header}>{header}</TableHead>)}</TableRow></TableHeader>
            <TableBody>
              {list.data.rows.map((row) => <TableRow key={row.id}>
                <TableCell className="font-medium">{row.referenceNumber}</TableCell>
                <TableCell>{row.productName}<span className="block text-xs text-muted-foreground">{row.productCode}</span></TableCell>
                <TableCell>{row.locationName}</TableCell><TableCell>{row.businessDate}</TableCell>
                <TableCell>{row.originalWeightKg}</TableCell><TableCell>{row.allocatedWeightKg}</TableCell>
                <TableCell className="font-semibold">{row.remainingWeightKg}</TableCell><TableCell>{row.sackCount}</TableCell>
                <TableCell>{Number(row.remainingWeightKg) === 0 ? "Fully allocated" : Number(row.allocatedWeightKg) > 0 ? "In progress" : "Available"}</TableCell>
                <TableCell className="max-w-56 whitespace-normal break-words">{row.notes || "—"}</TableCell>
                <TableCell><div className="flex flex-wrap gap-2"><Button className="min-h-11" disabled={mutation.isPending} onClick={() => setSelectedMaster(row)}>REF SACs</Button>{canManage && <Button variant="outline" className="min-h-11" disabled={mutation.isPending} onClick={() => startEdit(row)}>Edit details</Button>}</div></TableCell>
              </TableRow>)}
              {list.data.rows.length === 0 && <TableRow><TableCell colSpan={11}><EmptyState title="No master bales found." /></TableCell></TableRow>}
            </TableBody>
          </Table>
          <div className="flex items-center justify-between gap-2">
            <Button variant="outline" className="min-h-11" disabled={page === 1 || list.isFetching} onClick={() => setPage((old) => old - 1)}>Previous</Button>
            <span className="text-sm" aria-live="polite">Page {page}</span>
            <Button variant="outline" className="min-h-11" disabled={!list.data.hasMore || list.isFetching} onClick={() => setPage((old) => old + 1)}>Next</Button>
          </div>
        </>
      )}
    </section>
  );
}
