import { ErrorText } from "@/components/error-help/ErrorText";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { apiRequest, getAppDate } from "@/lib/queryClient";
import { API } from "./PropertiesIntercompanyPOImportTypes";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { poimportCatalog } from "@/i18n/catalog/poimport";
import { useSaveAction, shownOnScreen } from "@/hooks/use-save-action";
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
  return useSaveAction({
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
    onStart: () => setNeedsStatus(true),
    onSaved: () => void status.refetch(),
    // The panel shows the reason with what to check next.
    errorTitle: shownOnScreen,
  });
}

export function PropertiesCreditHandoverPanel({ erpCompanyId }: { erpCompanyId: number }) {
  const { t, tNode } = useModuleTranslation(poimportCatalog);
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
      <h3 className="font-semibold">{t("poimport.restoreOriginalChildCredit")}</h3>
      <p>{t("poimport.keepTheExistingChild")}</p>
      <Button
        variant="outline"
        disabled={status.isFetching || commit.isPending}
        onClick={voidAsync(async () => {
          setReviewed("");
          const r = await status.refetch();
          if (r.isSuccess) setNeedsStatus(false);
        })}
      >
        {status.isFetching ? t("poimport.reviewingAccounts") : t("poimport.previewCheckCreditHandover")}
      </Button>
      {status.error && (
        <ErrorText role="alert" className="text-destructive">
          {status.error.message}
        </ErrorText>
      )}
      {result ? (
        <p>
          {tNode("poimport.committedCreditHandoverUsd", {
            id: result.id,
            signedTransferTotal: result.payload.signedTransferTotal,
            count: result.payload.rows.length,
          })}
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
        <ErrorText role="alert" className="text-destructive">
          {tNode("poimport.checkStatusBeforeAny", { message: commit.error.message })}
        </ErrorText>
      )}
    </section>
  );
}

function CreditHandoverMappings({ p }: { p: Preview }) {
  const { t, tNode } = useModuleTranslation(poimportCatalog);
  return (
    <>
      <p className="font-medium">
        {tNode("poimport.totalReceivablesToCarry", { signedTransferTotal: p.data.plan.signedTransferTotal })}
      </p>
      {p.data.mappings.map((m) => {
        const row = p.data.plan.rows.find((r) => r.companyId === m.companyId);
        if (!row) return null;
        return (
          <p key={m.companyId}>
            {tNode("poimport.retainChildFormerParent", {
              name: m.name,
              originalChildAccountId: m.originalChildAccountId,
              formerReceivableId: m.formerReceivableId,
              propertiesReceivableId: m.propertiesReceivableId,
              carryBalance: row.carryBalance,
              value: row.heldReasons.length ? " — " + row.heldReasons.join("; ") : "",
            })}
          </p>
        );
      })}
      <p>{t("poimport.hadiRetainsItsNew")}</p>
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
  const { t, tNode } = useModuleTranslation(poimportCatalog);
  const { backup, setBackup, reviewed, setReviewed, confirmation, setConfirmation } = form;
  return (
    <>
      <label className="block">
        {t("poimport.verifiedRecoverableTestBackup")}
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
        {t("poimport.iReviewedTheExact")}
      </label>
      <label className="block">
        {tNode("poimport.type", { phrase })}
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
          p.data.plan.held || blocked || reviewed !== p.digest || backup.trim().length < 8 || confirmation !== phrase
        }
        isLoading={commit.isPending && t("poimport.postingAndReconciling")}
        onClick={() => commit.mutate(p)}
      >
        {t("poimport.applyCreditAccountHandover")}
      </Button>
    </>
  );
}
