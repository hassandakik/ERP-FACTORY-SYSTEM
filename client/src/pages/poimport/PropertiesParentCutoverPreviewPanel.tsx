import { ErrorText } from "@/components/error-help/ErrorText";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/queryClient";
import { API } from "./PropertiesIntercompanyPOImportTypes";
import type { TestParentReview } from "./PropertiesTestCutoverPanel";
import { ParentCutoverChildDecision } from "./ParentCutoverChildDecision";
import { ParentCutoverPlanDetails } from "./ParentCutoverPlanDetails";
import type { ChildDecision, CutoverCompany, CutoverLedger, ParentCutoverPlan } from "./parentCutoverTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { poimportCatalog, poimportText } from "@/i18n/catalog/poimport";
import { useSaveAction, shownOnScreen } from "@/hooks/use-save-action";

const NO_DECISION: ChildDecision = { action: "", evidence: "", receivableId: "", creditEvidence: "" };

function parentCutoverRequest(
  baselineDigest: string,
  children: CutoverCompany[],
  decisions: Record<number, ChildDecision>,
  oldCredit: (companyId: number) => number | null
) {
  return {
    baselineDigest,
    childDecisions: children.map((c) => ({
      companyId: c.id,
      action: decisions[c.id].action,
      evidence: decisions[c.id].evidence,
    })),
    legacyCredits: children
      .filter((c) => decisions[c.id].action === "reparent" && oldCredit(c.id) !== null)
      .map((c) => ({
        companyId: c.id,
        formerParentReceivableAccountId: Number(decisions[c.id].receivableId),
        evidence: decisions[c.id].creditEvidence,
      })),
  };
}

/** Every company has a decision with the evidence it needs. */
const everyChildDecided = (
  children: CutoverCompany[],
  decisions: Record<number, ChildDecision>,
  oldCredit: (id: number) => number | null
) =>
  children.every((c) => {
    const d = decisions[c.id];
    return (
      d?.action &&
      d.evidence.trim().length >= 8 &&
      (d.action !== "reparent" ||
        oldCredit(c.id) === null ||
        (Number(d.receivableId) > 0 && d.creditEvidence.trim().length >= 8))
    );
  });

/** The checked plan with what the test run needs from it. */
const reviewOf = (
  result: ParentCutoverPlan,
  baselineDigest: string,
  request: ReturnType<typeof parentCutoverRequest>
) => ({
  result,
  review: {
    baselineDigest,
    digest: result.digest,
    provisioningDigest: result.data.tradingSetup.digest,
    request,
    containerIds: result.data.outstandingOtwContainerIds,
  },
});

/** Refuses a plan of another baseline, or one that claims to change anything. */
function assertPreviewOnly({ data }: ParentCutoverPlan, baselineDigest: string) {
  if (
    data.baselineDigest !== baselineDigest ||
    data.productionActivationAuthorized !== false ||
    data.financialPostingAuthorized !== false
  )
    throw new Error(poimportText("poimport.unexpectedOrStaleCutover"));
}

export function PropertiesParentCutoverPreviewPanel({
  baselineDigest,
  asOf,
  formerParentId,
  propertiesId,
  topology,
  settings,
  ledgers,
  onTestReview,
}: {
  baselineDigest: string;
  asOf: string;
  formerParentId: number;
  propertiesId: number;
  topology: CutoverCompany[];
  settings: Array<{ companyId: number; parentCreditAccountId: number | null }>;
  ledgers: CutoverLedger[];
  onTestReview?: (value: TestParentReview | null) => void;
}) {
  const { t, tNode } = useModuleTranslation(poimportCatalog);
  const children = topology.filter((c) => c.parentCompanyId === formerParentId && c.id !== propertiesId);
  const [decisions, setDecisions] = useState<Record<number, ChildDecision>>({});
  const [plan, setPlan] = useState<ParentCutoverPlan | null>(null);
  const change = (id: number, patch: Partial<ChildDecision>) => {
    setPlan(null);
    onTestReview?.(null);
    setDecisions((old) => ({ ...old, [id]: { ...(old[id] ?? NO_DECISION), ...patch } }));
  };
  const oldCredit = (id: number) => settings.find((s) => s.companyId === id)?.parentCreditAccountId ?? null;
  const parentAccounts = ledgers.filter(
    (a) => a.companyId === formerParentId && a.active && !a.deletedAt && /asset|intercompany/i.test(a.accountType)
  );
  const complete = everyChildDecided(children, decisions, oldCredit);
  const preview = useSaveAction({
    mutationFn: async () => {
      const request = parentCutoverRequest(baselineDigest, children, decisions, oldCredit);
      const response = await apiRequest("POST", API + "/parent-cutover-preview", {
        erpCompanyId: formerParentId,
        asOf,
        ...request,
      });
      const result = (await response.json()) as ParentCutoverPlan;
      assertPreviewOnly(result, baselineDigest);
      return reviewOf(result, baselineDigest, request);
    },
    onStart: () => {
      setPlan(null);
      onTestReview?.(null);
    },
    onSaved: ({ result, review }) => {
      setPlan(result);
      onTestReview?.(review);
    },
    errorTitle: shownOnScreen,
  });
  const name = (id: number) => topology.find((c) => c.id === id)?.name ?? String(id);
  return (
    <section className="space-y-3 rounded-md border p-4" data-testid="properties-parent-cutover-preview">
      <h3 className="font-semibold">{t("poimport.phase5ParentAnd")}</h3>
      <p className="text-sm">
        {tNode("poimport.thisIsARead", { name: name(formerParentId), name2: name(propertiesId) })}
      </p>
      <p className="text-sm text-muted-foreground">{t("poimport.reviewEveryFormerChild")}</p>
      {children.map((c) => (
        <ParentCutoverChildDecision
          key={c.id}
          company={c}
          decision={decisions[c.id] ?? NO_DECISION}
          oldCredit={oldCredit(c.id)}
          parentAccounts={parentAccounts}
          disabled={preview.isPending}
          onChange={(patch) => change(c.id, patch)}
        />
      ))}
      <Button type="button" disabled={!complete || preview.isPending} onClick={() => preview.mutate()}>
        {preview.isPending ? t("poimport.checkingParentPlan") : t("poimport.previewParentCutover")}
      </Button>
      {preview.error && (
        <ErrorText role="alert" className="text-destructive text-sm">
          {preview.error.message}
        </ErrorText>
      )}
      {plan && <ParentCutoverPlanDetails plan={plan} companyName={name} />}
    </section>
  );
}
