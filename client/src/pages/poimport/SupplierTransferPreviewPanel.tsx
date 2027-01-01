import { ErrorText } from "@/components/error-help/ErrorText";
import { DataTable } from "@/components/ui/data-table";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/queryClient";
import { API } from "./PropertiesIntercompanyPOImportTypes";
import { HistoricalOtwPreviewPanel, type HistoricalOtwCandidate } from "./HistoricalOtwPreviewPanel";
import type { TestOtwReview } from "./PropertiesTestCutoverPanel";
import { downloadJson } from "@/lib/downloadBlob";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { poimportCatalog, poimportText } from "@/i18n/catalog/poimport";
import { useSaveAction, shownOnScreen } from "@/hooks/use-save-action";

type Mapping = {
  sourceSupplierId: number;
  action: "merge" | "create" | "hold";
  targetSupplierId: number | null;
  evidence: string;
};
type Plan = {
  digest: string;
  data: {
    baselineDigest: string;
    propertiesCompanyId: number;
    erpCompanyId: number;
    postingDate: string;
    rows: Array<{
      sourceSupplierId: number;
      sourceName: string;
      targetSupplierId: number | null;
      balance: string;
      targetBefore: string;
      heldReasons: string[];
      legs: {
        source: Array<{ debit: string; credit: string; clearing: boolean }>;
        target: Array<{ debit: string; credit: string; clearing: boolean }>;
      };
    }>;
    readySupplierIds: number[];
    unresolvedSourceSupplierIds: number[];
    signedTransferTotal: string;
    bridgeProjection: {
      grossPayables: string;
      grossAdvances: string;
      zeroCount: number;
      sourceClearingDelta: string;
      propertiesClearingDelta: string;
      groupMatchedClearing: string;
      groupClearingDifference: string;
    };
    postingAuthorized: false;
  };
};

function money(value: string) {
  return value.startsWith("-") ? value.slice(1) + " Cr" : value === "0.00" ? value : value + " Dr";
}

type TransferLeg = { clearing: boolean; debit: string; credit: string };

const legsText = (legs: readonly TransferLeg[]) =>
  legs
    .map((line) =>
      poimportText(line.clearing ? "poimport.clearingLeg" : "poimport.supplierLeg", {
        debit: line.debit,
        credit: line.credit,
      })
    )
    .join("; ") || poimportText("poimport.noJournal");

/** Refuses a plan of other companies or another baseline, or one that claims to post. */
function assertPlanMatches({ data }: Plan, asked: { companyId: number; erpCompanyId: number; baselineDigest: string }) {
  if (
    data.baselineDigest !== asked.baselineDigest ||
    data.propertiesCompanyId !== asked.companyId ||
    data.erpCompanyId !== asked.erpCompanyId ||
    data.postingAuthorized !== false
  ) {
    throw new Error(poimportText("poimport.transferPreviewDoesNot"));
  }
}

export function SupplierTransferPreviewPanel(props: {
  companyId: number;
  erpCompanyId: number;
  asOf: string;
  baselineDigest: string;
  mappings: Mapping[];
  candidates: HistoricalOtwCandidate[];
  onTestReview?: (value: TestOtwReview | null) => void;
}) {
  const { t, tNode } = useModuleTranslation(poimportCatalog);
  const [reason, setReason] = useState("");
  const [plan, setPlan] = useState<Plan | null>(null);
  const [error, setError] = useState("");
  const run = useSaveAction({
    mutationFn: async () => {
      const res = await apiRequest("POST", API + "/supplier-transfer-preview", {
        erpCompanyId: props.erpCompanyId,
        asOf: props.asOf,
        baselineDigest: props.baselineDigest,
        mappings: props.mappings,
        postingDate: props.asOf,
        reason,
      });
      const result = (await res.json()) as Plan;
      assertPlanMatches(result, props);
      return result;
    },
    onStart: () => {
      setPlan(null);
      props.onTestReview?.(null);
      setError("");
    },
    onSaved: (result) => setPlan(result),
    errorTitle: shownOnScreen,
    onFailed: (err) => setError(err.message ?? ""),
  });
  const download = () => {
    if (!plan) return;
    downloadJson(plan, "supplier-centralization-preview-" + props.erpCompanyId + "-" + props.asOf + ".json");
  };
  return (
    <section className="space-y-3 rounded-md border p-4" data-testid="properties-supplier-transfer-preview">
      <h3 className="font-semibold">{t("poimport.phase3SupplierHistory")}</h3>
      <p className="text-sm text-muted-foreground">{t("poimport.previewPairedNonCash")}</p>
      <label className="block text-sm">
        {t("poimport.documentedCutoverReason")}
        <input
          className="block w-full rounded-md border border-input bg-background p-2"
          value={reason}
          maxLength={1000}
          disabled={run.isPending}
          onChange={(e) => {
            setReason(e.target.value);
            setPlan(null);
            props.onTestReview?.(null);
          }}
        />
      </label>
      <Button type="button" disabled={run.isPending || reason.trim().length < 10} onClick={() => run.mutate()}>
        {run.isPending ? t("poimport.revalidatingEvidence") : t("poimport.previewSupplierTransferJournal")}
      </Button>
      {error && (
        <ErrorText role="alert" className="text-sm text-destructive">
          {error}
        </ErrorText>
      )}
      {plan && (
        <>
          <p className="text-sm">
            {tNode("poimport.eligibleForRehearsalHeld", { count: plan.data.readySupplierIds.length })}{" "}
            {plan.data.rows.filter((r) => r.heldReasons.length).length}{" "}
            {tNode("poimport.unreviewed2", { count: plan.data.unresolvedSourceSupplierIds.length })}
          </p>
          <p className="text-sm">
            {tNode("poimport.signedBalanceToTransfer", { money: money(plan.data.signedTransferTotal) })}
          </p>
          <div className="grid gap-2 rounded border p-3 text-sm sm:grid-cols-2">
            <p>{tNode("poimport.payables", { money: money("-" + plan.data.bridgeProjection.grossPayables) })}</p>
            <p>{tNode("poimport.advances", { money: money(plan.data.bridgeProjection.grossAdvances) })}</p>
            <p>
              {tNode("poimport.oldCompanyClearing", { money: money(plan.data.bridgeProjection.sourceClearingDelta) })}
            </p>
            <p>
              {tNode("poimport.propertiesClearing", {
                money: money(plan.data.bridgeProjection.propertiesClearingDelta),
              })}
            </p>
            <p>
              {tNode("poimport.groupClearingDifference", {
                groupClearingDifference: plan.data.bridgeProjection.groupClearingDifference,
              })}
            </p>
            <p>{tNode("poimport.zeroBalanceHistoryOnly", { zeroCount: plan.data.bridgeProjection.zeroCount })}</p>
          </div>
          <p className="text-xs text-muted-foreground">{t("poimport.matchedClearingIsNot")}</p>
          <p className="break-all text-xs text-muted-foreground">
            {tNode("poimport.planSha256", { digest: plan.digest })}
          </p>
          <div className="overflow-x-auto">
            <DataTable
              columns={[
                {
                  id: "source",
                  header: t("poimport.originalSupplierHeading"),
                  cell: (row) => `${row.sourceName} #${row.sourceSupplierId}`,
                },
                {
                  id: "target",
                  header: t("poimport.propertiesTarget"),
                  cell: (row) => row.targetSupplierId ?? t("poimport.newSupplierIfApproved"),
                },
                { id: "balance", header: t("poimport.balance"), cell: (row) => money(row.balance) },
                {
                  id: "sourceJournal",
                  header: t("poimport.originalSupplierJournal"),
                  cell: (row) => legsText(row.legs.source),
                },
                {
                  id: "targetJournal",
                  header: t("poimport.propertiesSupplierJournal"),
                  cell: (row) => legsText(row.legs.target),
                },
                {
                  id: "review",
                  header: t("poimport.review"),
                  cell: (row) => row.heldReasons.join(", ") || t("poimport.eligibleForIsolatedRehearsal2"),
                },
              ]}
              rows={plan.data.rows}
              rowKey={(row) => row.sourceSupplierId}
            />
          </div>
          <Button variant="outline" type="button" onClick={download}>
            {t("poimport.downloadTransferPlan")}
          </Button>
        </>
      )}
      <div id="properties-cutover-phase4" className="scroll-mt-24">
        {plan ? (
          <HistoricalOtwPreviewPanel key={plan.digest} {...props} reason={reason} supplierPlanDigest={plan.digest} />
        ) : (
          <section className="space-y-2 rounded-md border p-4">
            <h3 className="font-semibold">{t("poimport.phase4TransferExisting")}</h3>
            <p className="text-sm">{t("poimport.enterTheDocumentedCutover")}</p>
          </section>
        )}
      </div>
    </section>
  );
}
