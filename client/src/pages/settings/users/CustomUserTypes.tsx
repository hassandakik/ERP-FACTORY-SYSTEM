import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { customPermissions, type CustomUserType, type TypeEditorData } from "@shared/customUserTypes";

const endpoint = "/api/settings/role-permissions";

function toggle<T>(items: T[], item: T) {
  return items.includes(item) ? items.filter((value) => value !== item) : [...items, item];
}

export function CustomUserTypes() {
  const { selectedCompany } = useCompany();
  return selectedCompany ? <TypePanel key={selectedCompany.id} companyId={selectedCompany.id} /> : null;
}

function TypePanel({ companyId }: { companyId: number }) {
  const [draft, setDraft] = useState<{ entry: CustomUserType; revision: number } | null>(null);
  const queryClient = useQueryClient();
  const query = useQuery<TypeEditorData>({
    queryKey: [endpoint, "customTypes", companyId],
    queryFn: async () => {
      const response = await apiRequest("GET", endpoint + "?view=customTypes&companyId=" + companyId);
      return response.json();
    },
  });
  const save = useMutation({
    mutationFn: async (remove: boolean) => {
      await apiRequest("PUT", endpoint, { customType: { companyId, ...draft, remove } });
    },
    onSuccess: async () => {
      setDraft(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: [endpoint] }),
        queryClient.invalidateQueries({ predicate: (q) =>
          q.queryKey.some((key) => typeof key === "string" && key.startsWith("/api/user-feature-overrides")) }),
      ]);
    },
  });
  const data = query.data;
  const edit = (entry: CustomUserType) => {
    save.reset();
    if (data) setDraft({ entry, revision: data.revision });
  };
  const exists = data?.types.find((type) => type.id === draft?.entry.id);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Custom user types</CardTitle>
        <p className="text-sm text-muted-foreground">
          Share permissions across Normal Users in this company. Each person can have one type.
          App, location and factory page restrictions still apply.
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        {query.isLoading && <p>Loading user types…</p>}
        {query.isError && <Button variant="outline" onClick={() => void query.refetch()}>Retry loading types</Button>}
        {data && !draft && <>
          {data.types.map((type) => (
            <div key={type.id} className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
              <div className="min-w-0 break-words">
                <strong>{type.name}</strong> · {type.members.length} users · {type.grants.length} permissions
                <p className="text-sm text-muted-foreground">
                  {data.people.filter((p) => type.members.includes(p.id)).map((p) => p.username).join(", ")}
                </p>
              </div>
              <Button variant="outline" onClick={() => edit(type)}>Edit</Button>
            </div>
          ))}
          <Button disabled={save.isPending} onClick={() =>
            edit({ id: crypto.randomUUID(), name: "", members: [], grants: [] })}>
            Create user type
          </Button>
        </>}
        {draft && data && <fieldset disabled={save.isPending} className="min-w-0 space-y-4">
          <TypeFields data={data} entry={draft.entry} update={(entry) => setDraft({ ...draft, entry })} />
          <p className="text-sm">
            Saving signs affected users out of this company. Unchecked permissions are denied.
            Removing a user restores their previous role and individual permissions.
          </p>
          {save.error && <p role="alert" className="text-destructive">{save.error.message}</p>}
          <div className="flex flex-wrap gap-2">
            <Button disabled={!draft.entry.name.trim()} onClick={() => save.mutate(false)}>
              {save.isPending ? "Saving…" : "Save type and assignments"}
            </Button>
            <Button variant="outline" onClick={() => { setDraft(null); void query.refetch(); }}>Cancel</Button>
            {exists && !exists.members.length && !draft.entry.members.length &&
              <Button variant="destructive" onClick={() => {
                if (window.confirm("Delete unused type " + exists.name + "?")) save.mutate(true);
              }}>Delete unused type</Button>}
          </div>
        </fieldset>}
      </CardContent>
    </Card>
  );
}

interface FieldsProps {
  entry: CustomUserType;
  data: TypeEditorData;
  update: (entry: CustomUserType) => void;
}

function TypeFields({ entry, data, update }: FieldsProps) {
  const [search, setSearch] = useState("");
  const visible = customPermissions.filter((p) =>
    [p.group, p.label, p.type].join(" ").toLowerCase().includes(search.trim().toLowerCase()));
  return <>
    <label className="block">Type name
      <Input value={entry.name} maxLength={80} placeholder="Warehouse team"
        onChange={(e) => update({ ...entry, name: e.target.value })} />
    </label>
    <div>
      <strong>Permissions ({entry.grants.length})</strong>
      <Input aria-label="Find permissions" placeholder="Search modules, pages and actions"
        value={search} onChange={(e) => setSearch(e.target.value)} />
      <div className="max-h-72 overflow-auto rounded border p-3">
        {!visible.length && <p>No matching permissions.</p>}
        {[...new Set(visible.map((p) => p.group))].map((group) => (
          <fieldset key={group} className="mb-3 grid gap-2 sm:grid-cols-2">
            <legend className="mb-2 font-medium">{group}</legend>
            {visible.filter((p) => p.group === group).map((p) => (
              <label key={p.key} className="flex items-center gap-2 text-sm" title={p.description}>
                <input type="checkbox" checked={entry.grants.includes(p.key)}
                  onChange={() => update({ ...entry, grants: toggle(entry.grants, p.key) })} />
                {p.label}
              </label>
            ))}
          </fieldset>
        ))}
      </div>
    </div>
    <fieldset>
      <legend className="font-medium">Assigned users ({entry.members.length})</legend>
      {!data.people.length && <p>Add Normal Users in this company to assign them here.</p>}
      <div className="grid max-h-48 gap-2 overflow-auto py-2 sm:grid-cols-2">
        {data.people.map((person) => {
          const other = data.types.find((t) => t.id !== entry.id && t.members.includes(person.id));
          return <label key={person.id} className="flex items-center gap-2 text-sm">
            <input type="checkbox" disabled={!!other} checked={entry.members.includes(person.id)}
              onChange={() => update({ ...entry, members: toggle(entry.members, person.id) })} />
            {person.username}{other && " · " + other.name}
          </label>;
        })}
      </div>
    </fieldset>
  </>;
}
