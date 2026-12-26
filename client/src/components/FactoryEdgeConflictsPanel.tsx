import type { ApplicationMessageKey } from "@/i18n/applicationTranslations";
import type { MessageParams } from "@shared/i18n/messageFormat";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { DataTableColumn } from "@/components/ui/data-table";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { apiRequestPrivileged } from "@/lib/queryClient";
import { useOptionalApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { applicationEnglishTranslations } from "@/i18n/applicationTranslations";
import { DataTable } from "@/components/ui/data-table";
import { FactoryEdgeOperatorConfirmDialog, operatorErrorCode } from "@/components/FactoryEdgeOperatorConfirmDialog";
import { panelsText } from "@/i18n/catalog/panels";

interface HeldRecord {
  stream: string;
  sequence: string;
  kind: string;
  code: string;
  detectedAt: string;
  canApprove: boolean;
}

function parseHeld(value: unknown): HeldRecord[] | null {
  if (!value || typeof value !== "object" || !Array.isArray((value as { conflicts?: unknown }).conflicts)) return null;
  const rows: HeldRecord[] = [];
  for (const row of (value as { conflicts: unknown[] }).conflicts) {
    if (!row || typeof row !== "object") return null;
    const r = row as Record<string, unknown>;
    if (
      typeof r.stream !== "string" ||
      typeof r.sequence !== "string" ||
      typeof r.kind !== "string" ||
      typeof r.code !== "string" ||
      typeof r.detectedAt !== "string" ||
      typeof r.canApprove !== "boolean"
    ) {
      return null;
    }
    rows.push({
      stream: r.stream,
      sequence: r.sequence,
      kind: r.kind,
      code: r.code,
      detectedAt: r.detectedAt,
      canApprove: r.canApprove,
    });
  }
  return rows;
}

type Pending = { record: HeldRecord; decision: "approve-override" | "reject-event" };

function edgeConflictsPanelColumns({
  t,
  setPending,
}: {
  t: (key: ApplicationMessageKey, params?: MessageParams) => string;
  setPending: Dispatch<SetStateAction<Pending | null>>;
}): DataTableColumn<HeldRecord>[] {
  return [
    {
      id: "edgeConflictsStream",
      header: t("edge.conflicts.stream"),
      className: "font-mono",
      cell: (record) => record.stream,
    },
    {
      id: "edgeConflictsSequence",
      header: t("edge.conflicts.sequence"),
      className: "font-mono",
      cell: (record) => record.sequence,
    },
    {
      id: "edgeConflictsCode",
      header: t("edge.conflicts.code"),
      className: "font-mono",
      cell: (record) => record.code,
    },
    {
      id: "actions",
      header: "",
      label: panelsText("panels.actions"),
      align: "end",
      className: "space-x-1",
      cell: (record) => (
        <>
          {record.canApprove && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setPending({ record, decision: "approve-override" })}
              data-testid={`button-edge-approve-${record.stream}-${record.sequence}`}
            >
              {t("edge.conflicts.approve")}
            </Button>
          )}
          <Button
            size="sm"
            variant="outline"
            onClick={() => setPending({ record, decision: "reject-event" })}
            data-testid={`button-edge-reject-${record.stream}-${record.sequence}`}
          >
            {t("edge.conflicts.reject")}
          </Button>
        </>
      ),
    },
  ];
}

/**
 * Phase 10 cloud operator console: offline records held by the cloud apply,
 * with Approve (only where the rules allow it) and Reject. Renders nothing on
 * an ordinary cloud instance, on the factory server, or for users who are not
 * Admin/Developer of the approved company (the endpoint answers 404/403).
 */
export function FactoryEdgeConflictsPanel() {
  const [held, setHeld] = useState<HeldRecord[] | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const language = useOptionalApplicationLanguage();
  const t = language?.t ?? ((key: keyof typeof applicationEnglishTranslations) => applicationEnglishTranslations[key]);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/edge/operator/conflicts", { credentials: "include", cache: "no-store" });
      if (!res.ok || !(res.headers.get("content-type") ?? "").includes("json")) {
        setHeld(null);
        return;
      }
      setHeld(parseHeld(await res.json()));
    } catch {
      setHeld(null);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (!held) return null;

  const decide = async ({ reason, password }: { reason: string; password: string }) => {
    if (!pending) return;
    setBusy(true);
    setError(null);
    try {
      await apiRequestPrivileged("POST", "/api/edge/operator/conflicts/decide", {
        stream: pending.record.stream,
        sequence: pending.record.sequence,
        decision: pending.decision,
        reason,
        password,
      });
      setPending(null);
      await load();
    } catch (failure) {
      setError(operatorErrorCode(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      data-testid="factory-edge-conflicts-panel"
      aria-labelledby="factory-edge-conflicts-title"
      className="rounded-md border p-3 space-y-2"
    >
      <h3 id="factory-edge-conflicts-title" className="text-sm font-semibold">
        {t("edge.conflicts.title")}
      </h3>
      {held.length === 0 ? (
        <p className="text-xs text-muted-foreground" data-testid="text-edge-conflicts-empty">
          {t("edge.conflicts.empty")}
        </p>
      ) : (
        <DataTable
          columns={edgeConflictsPanelColumns({ t, setPending })}
          rows={held}
          rowKey={(record) => `${record.stream}-${record.sequence}`}
          rowProps={(record) => ({ "data-testid": `row-edge-conflict-${record.stream}-${record.sequence}` })}
          mobileLayout="scroll"
        />
      )}
      <FactoryEdgeOperatorConfirmDialog
        open={pending !== null}
        title={pending?.decision === "approve-override" ? t("edge.conflicts.approve") : t("edge.conflicts.reject")}
        description={
          pending?.decision === "approve-override" ? t("edge.conflicts.approveHelp") : t("edge.conflicts.rejectHelp")
        }
        pending={busy}
        error={error}
        onCancel={() => {
          setPending(null);
          setError(null);
        }}
        onConfirm={(input) => void decide(input)}
      />
    </section>
  );
}
