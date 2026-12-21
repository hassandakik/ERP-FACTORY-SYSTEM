import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Input } from "@/components/ui/input";

type Party = { id: number; code: string; legalName: string; phone?: string | null; active: boolean };

/** No balance widgets, statement links, or financial export actions. */
export function RestrictedPartyDirectory({ kind, companyId }: { kind: "suppliers" | "customers"; companyId?: number }) {
  const [search, setSearch] = useState("");
  const { data, isError, isLoading } = useQuery<Party[]>({
    queryKey: ["/api/" + kind, companyId, "restricted-directory"],
    queryFn: async () => {
      const response = await fetch("/api/" + kind, { credentials: "include", cache: "no-store" });
      if (!response.ok) throw new Error("Party directory unavailable");
      return response.json();
    },
    enabled: companyId !== undefined,
  });
  const rows = (data ?? []).filter((row) =>
    (row.legalName + " " + row.code).toLowerCase().includes(search.toLowerCase())
  );
  return (
    <section className="space-y-3 p-4">
      <h2 className="font-semibold capitalize">{kind}</h2>
      <p className="text-sm text-muted-foreground">
        Financial balances, statements and exports are restricted by your user type.
      </p>
      <Input
        aria-label="Search parties"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder="Search by name or code"
      />
      {isLoading && <p>Loading…</p>}
      {isError && <p role="alert">Could not load the party directory.</p>}
      {!isLoading && !isError && (
        <div className="divide-y rounded border">
          {rows.length === 0 && <p className="p-3 text-sm">No matching parties.</p>}
          {rows.map((row) => (
            <div key={row.id} className="p-3">
              <strong>{row.legalName}</strong>
              <p className="text-sm text-muted-foreground">
                {row.code}
                {row.phone ? " · " + row.phone : ""}
              </p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
