import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ClipboardList, RefreshCw } from "lucide-react";
import { useCompany } from "@/contexts/CompanyContext";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SearchField } from "@/components/ui/search-field";
import { permissionAuditDiff, type AuditRule } from "./permissionAuditDiff";

type AuditRecord = {
  revision: string | number;
  actorId: string;
  subjectType: "role" | "user" | "policy_mode";
  subjectKey: string;
  beforeRules: AuditRule[];
  afterRules: AuditRule[];
  reason: string;
  createdAt: string;
};
type AuditResponse = { companyId: number; records: AuditRecord[] };

/** Shadow-only audit viewer. Never activates a permission or modifies audit history. */
export function PermissionChangeAudit() {
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?.id;
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const audit = useQuery<AuditResponse>({
    queryKey: ["/api/permissions-v2/audit", companyId],
    queryFn: async () => {
      const response = await fetch("/api/permissions-v2/audit?limit=100", {
        credentials: "include",
        cache: "no-store",
      });
      if (!response.ok) throw new Error(`Audit records unavailable (HTTP ${response.status})`);
      return response.json() as Promise<AuditResponse>;
    },
    enabled: !!companyId,
    retry: false,
    refetchOnWindowFocus: true,
  });
  const records = useMemo(() => {
    const data = audit.data;
    if (!data || !companyId || data.companyId !== companyId) return [];
    return filterAuditRecords(data.records ?? [], search);
  }, [audit.data, companyId, search]);
  return (
    <Card className="min-w-0">
      <PermissionAuditHeader />
      <CardContent className="min-w-0 space-y-3 px-3 sm:px-6">
        <div className="flex flex-wrap items-center gap-2">
          <SearchField
            aria-label="Filter permission audit"
            placeholder="Filter by actor, role, user, revision or reason"
            value={search}
            onValueChange={setSearch}
            wrapperClassName="min-w-0 flex-1 basis-full sm:basis-48"
          />
          <Button
            size="sm"
            className="min-h-11"
            variant="outline"
            disabled={audit.isFetching || !companyId}
            onClick={() => void audit.refetch()}
          >
            <RefreshCw className="me-1 h-4 w-4" aria-hidden="true" /> Refresh
          </Button>
        </div>
        {audit.isLoading && (
          <p role="status" className="text-sm text-muted-foreground">
            Loading audit history…
          </p>
        )}
        {audit.isError && (
          <p role="alert" className="text-sm text-destructive">
            {audit.error.message}. Check the shadow database migration and your company access.
            <ErrorHelpButton />
          </p>
        )}
        {audit.data && audit.data.companyId !== companyId && (
          <p role="alert" className="text-sm text-destructive">
            Company context changed. Refresh to view correct records.
            <ErrorHelpButton />
          </p>
        )}
        {audit.isSuccess && records.length === 0 && (
          <p className="text-sm text-muted-foreground">No staged permission changes match this filter.</p>
        )}
        <div
          className="max-h-[480px] max-sm:max-h-none max-sm:overflow-visible space-y-2 overflow-y-auto"
          role="region"
          aria-label="Permission audit records"
        >
          {records.map((record) => {
            const key = `${record.revision}:${record.subjectType}:${record.subjectKey}`;
            const changes = permissionAuditDiff(record.beforeRules, record.afterRules);
            const open = expanded === key;
            return (
              <div key={key} className="min-w-0 rounded-xl border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 [overflow-wrap:anywhere] text-sm">
                    <span className="font-semibold">Revision {record.revision}</span>
                    <span className="ms-2 text-muted-foreground">
                      {record.subjectType}: {record.subjectKey}
                    </span>
                    <p className="text-xs text-muted-foreground">
                      Actor: {record.actorId} · {new Date(record.createdAt).toLocaleString()}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    className="min-h-11"
                    variant="outline"
                    aria-expanded={open}
                    onClick={() => setExpanded(open ? null : key)}
                  >
                    {open ? "Hide changes" : `View ${changes.length} changes`}
                  </Button>
                </div>
                <p className="mt-2 [overflow-wrap:anywhere] text-sm">{record.reason}</p>
                {open && (
                  <div className="mt-2 max-h-60 min-w-0 overflow-y-auto rounded-lg bg-muted/40 p-3 text-sm [overflow-wrap:anywhere]">
                    {changes.length === 0 ? (
                      <p>No rule delta recorded.</p>
                    ) : (
                      changes.map((row) => (
                        <p key={row.key} className="border-b py-1 last:border-0">
                          <span className="font-medium">{row.key}</span>: {row.before} → <strong>{row.after}</strong>
                        </p>
                      ))
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <p className="text-xs text-muted-foreground">
          Displays up to the latest 100 staged revisions for this company. The underlying audit is append-only.
        </p>
      </CardContent>
    </Card>
  );
}

function filterAuditRecords(records: AuditRecord[], search: string) {
  const term = search.trim().toLowerCase();
  return records.filter((record) =>
    [record.actorId, record.subjectKey, record.subjectType, record.reason, String(record.revision)].some((value) =>
      value.toLowerCase().includes(term)
    )
  );
}

function PermissionAuditHeader() {
  return (
    <CardHeader className="space-y-2 px-3 sm:px-6">
      <CardTitle className="flex items-center gap-2 text-lg">
        <ClipboardList className="h-5 w-5" aria-hidden="true" /> Permission change audit
      </CardTitle>
      <CardDescription>
        Read-only history of this company's staged role and user permissions. Changes shown here are not live
        authorization.
      </CardDescription>
    </CardHeader>
  );
}
