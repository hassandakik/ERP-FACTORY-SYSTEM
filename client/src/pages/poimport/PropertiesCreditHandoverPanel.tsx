import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { apiRequest, getAppDate } from "@/lib/queryClient";
import { API } from "./PropertiesIntercompanyPOImportTypes";
import { voidAsync } from "@/lib/voidAsync";
type Row = {
  companyId: number;
  name: string;
  originalChildAccountId: number;
  propertiesReceivableId: number;
  formerReceivableId: number;
};
type Preview = {
  digest: string;
  data: {
    asOf: string;
    plan: {
      held: boolean;
      signedTransferTotal: string;
      rows: { companyId: number; carryBalance: string; heldReasons: string[] }[];
    };
    mappings: Row[];
  };
};
type Status = {
  committed: boolean;
  preview?: Preview;
  result?: { id: number; payload: { signedTransferTotal: string; rows: Row[] } };
};
const phrase = "REUSE ORIGINAL CREDIT ACCOUNTS ON TEST";
function useCreditHandoverCommit({
  erpCompanyId,
  confirmation,
  backup,
  setNeedsStatus,
  status,
}: {
  erpCompanyId: number;
  confirmation: string;
  backup: string;
  setNeedsStatus: (value: boolean) => void;
  status: { refetch: () => Promise<unknown> };
}) {
  return useMutation({
    retry: false,
    mutationFn: async (preview: Preview) =>
      (await (
        await apiRequest(
          "POST",
          API + "/test-cutover-commit",
          {
            mode: "credit-handover",
            erpCompanyId,
            asOf: preview.data.asOf,
            expectedDigest: preview.digest,
            confirmation,
            backupReference: backup,
          },
          false,
          900000
        )
      ).json()) as Status,
    onMutate: () => setNeedsStatus(true),
    onSuccess: () => {
      void status.refetch();
    },
  });
}

export function PropertiesCreditHandoverPanel({ erpCompanyId }: { erpCompanyId: number }) {
  const [backup, setBackup] = useState(""),
    [reviewed, setReviewed] = useState(""),
    [confirmation, setConfirmation] = useState("");
  const [needsStatus, setNeedsStatus] = useState(false);
  const asOf = getAppDate();
  const url = API + "/test-cutover-status?creditHandover=1&erpCompanyId=" + erpCompanyId + "&asOf=" + asOf;
  const status = useQuery({
    queryKey: [url],
    queryFn: async () => (await (await apiRequest("GET", url, undefined, false, 180000)).json()) as Status,
    enabled: false,
    retry: false,
  });
  const commit = useCreditHandoverCommit({ erpCompanyId, confirmation, backup, setNeedsStatus, status });
  const result = commit.data?.result ?? status.data?.result,
    p = status.data?.preview;
  return (
    <section className="rounded border p-3 space-y-3 text-sm">
      <h3 className="font-semibold">Restore original child credit accounts</h3>
      <p>
        Keep the existing child ledger IDs and balances. Carry the original parent receivables into Properties using
        balanced, dated journals. Original statements and the completed OTW migration remain intact.
      </p>
      <Button
        variant="outline"
        disabled={status.isFetching || commit.isPending}
        onClick={voidAsync(async () => {
          setReviewed("");
          const r = await status.refetch();
          if (r.isSuccess) setNeedsStatus(false);
        })}
      >
        {status.isFetching ? "Reviewing accounts…" : "Preview / check credit handover"}
      </Button>
      {status.error && (
        <p role="alert" className="text-destructive">
          {status.error.message}
          <ErrorHelpButton />
        </p>
      )}
      {result ? (
        <p>
          Committed credit handover #{result.id}: USD {result.payload.signedTransferTotal}; {result.payload.rows.length}{" "}
          original child accounts retained.
        </p>
      ) : (
        p && (
          <>
            <CreditHandoverMappings p={p} />
            <CreditHandoverConfirmForm
              p={p}
              form={{ backup, setBackup, reviewed, setReviewed, confirmation, setConfirmation }}
              commit={commit}
              blocked={needsStatus || status.isFetching}
            />
          </>
        )
      )}
      {commit.error && (
        <p role="alert" className="text-destructive">
          {commit.error.message}. Check status before any retry.
          <ErrorHelpButton />
        </p>
      )}
    </section>
  );
}

function CreditHandoverMappings({ p }: { p: Preview }) {
  return (
    <>
      <p className="font-medium">Total receivables to carry: USD {p.data.plan.signedTransferTotal}</p>
      {p.data.mappings.map((m) => {
        const row = p.data.plan.rows.find((r) => r.companyId === m.companyId);
        if (!row) return null;
        return (
          <p key={m.companyId}>
            {m.name}: retain child #{m.originalChildAccountId}, former parent #{m.formerReceivableId} → Properties #
            {m.propertiesReceivableId}, USD {row.carryBalance}
            {row.heldReasons.length ? " — " + row.heldReasons.join("; ") : ""}
          </p>
        );
      })}
      <p>Hadi retains its new pair. Existing supplier-partner companies are excluded.</p>
    </>
  );
}

interface CreditHandoverFormState {
  backup: string;
  setBackup: (value: string) => void;
  reviewed: string;
  setReviewed: (value: string) => void;
  confirmation: string;
  setConfirmation: (value: string) => void;
}

function CreditHandoverConfirmForm({
  p,
  form,
  commit,
  blocked,
}: {
  p: Preview;
  form: CreditHandoverFormState;
  commit: { isPending: boolean; mutate: (preview: Preview) => void };
  blocked: boolean;
}) {
  const { backup, setBackup, reviewed, setReviewed, confirmation, setConfirmation } = form;
  return (
    <>
      <label className="block">
        Verified recoverable test backup
        <input
          className="block w-full rounded border bg-background p-2"
          value={backup}
          disabled={commit.isPending}
          onChange={(e) => setBackup(e.target.value)}
          maxLength={2000}
        />
      </label>
      <label className="flex gap-2">
        <input
          type="checkbox"
          checked={reviewed === p.digest}
          disabled={commit.isPending || p.data.plan.held}
          onChange={(e) => setReviewed(e.target.checked ? p.digest : "")}
        />
        I reviewed the exact balances and authorize this isolated demo handover.
      </label>
      <label className="block">
        Type {phrase}
        <input
          className="block w-full rounded border bg-background p-2"
          value={confirmation}
          disabled={commit.isPending}
          onChange={(e) => setConfirmation(e.target.value)}
        />
      </label>
      <Button
        variant="destructive"
        disabled={
          p.data.plan.held ||
          blocked ||
          commit.isPending ||
          reviewed !== p.digest ||
          backup.trim().length < 8 ||
          confirmation !== phrase
        }
        onClick={() => commit.mutate(p)}
      >
        {commit.isPending ? "Posting and reconciling…" : "Apply credit account handover"}
      </Button>
    </>
  );
}
