import { Button } from "@/components/ui/button";
import { downloadJson } from "@/lib/downloadBlob";
import type { ParentCutoverPlan } from "./parentCutoverTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { poimportCatalog } from "@/i18n/catalog/poimport";

type PlanData = ParentCutoverPlan["data"];

function PlannedCreditPairs({ rows }: { rows: PlanData["pairRows"] }) {
  const { t, tNode } = useModuleTranslation(poimportCatalog);
  return (
    <>
      {rows.map((row) => (
        <div key={row.companyId} className="border-t pt-2 text-sm">
          <p>
            {tNode("poimport.oldCreditOldReceivable", {
              companyName: row.companyName,
              oldCreditAccountId: row.oldCreditAccountId ?? t("poimport.none"),
              oldCreditBalance: row.oldCreditBalance ?? t("poimport.unverified"),
              oldParentReceivableAccountId: row.oldParentReceivableAccountId ?? t("poimport.none"),
              oldParentReceivableBalance: row.oldParentReceivableBalance ?? t("poimport.unverified"),
            })}
          </p>
          <p>
            {tNode("poimport.newOpening", {
              childCode: row.newCreditPair.childCode,
              parentCode: row.newCreditPair.parentCode,
              openingBalance: row.newCreditPair.openingBalance,
            })}
          </p>
          <p>
            {tNode("poimport.tradingRelationship", {
              relationshipId: row.relationshipId ?? t("poimport.notConfigured"),
            })}
          </p>
        </div>
      ))}
    </>
  );
}

function PlannedTradingSetup({
  setup,
  companyName,
}: {
  setup: PlanData["tradingSetup"];
  companyName: (id: number) => string;
}) {
  const { t, tNode } = useModuleTranslation(poimportCatalog);
  return (
    <details className="rounded border p-3">
      <summary className="font-medium">{t("poimport.dedicatedTradingSetupRead")}</summary>
      <p className="text-sm">
        {tNode("poimport.proposedZeroOpeningLedgers", {
          ledgers: setup.data.counts.ledgers,
          suppliers: setup.data.counts.suppliers,
          relationships: setup.data.counts.relationships,
        })}
      </p>
      {setup.data.ledgers.map((a) => (
        <p key={a.companyId + ":" + a.code} className="text-xs">
          {companyName(a.companyId)} · {a.code} · {a.name} · {a.accountType} · {a.openingBalance}
        </p>
      ))}
      {setup.data.pairs.map((p) => (
        <p key={p.companyId} className="text-xs">
          {tNode("poimport.partnerSupplier", {
            name: companyName(p.companyId),
            code: p.partner.code,
            name2: p.partner.name,
          })}
        </p>
      ))}
      {setup.data.heldReasons.length > 0 && (
        <p className="text-sm text-destructive">
          {tNode("poimport.dedicatedSetupHoldsExisting", {
            heldReasons: setup.data.heldReasons.join("; "),
          })}
        </p>
      )}
      <p className="break-all text-xs">{tNode("poimport.setupSha256", { digest: setup.digest })}</p>
    </details>
  );
}

/** The read-only plan returned by the server, with its holds and its download. */
export function ParentCutoverPlanDetails({
  plan,
  companyName,
}: {
  plan: ParentCutoverPlan;
  companyName: (id: number) => string;
}) {
  const { t, tNode } = useModuleTranslation(poimportCatalog);
  return (
    <div className="space-y-2 rounded border p-3">
      <p className="font-medium">
        {tNode("poimport.plannedPurchasingCompanies", {
          enrolledCompanyIds: plan.data.topology.enrolledCompanyIds.map(companyName).join(", "),
        })}
      </p>
      <p className="text-sm">
        {tNode("poimport.globalParentOutstandingOtw", {
          globalParentBefore: plan.data.topology.globalParentBefore,
          globalParentAfter: plan.data.topology.globalParentAfter,
          count: plan.data.outstandingOtwContainerIds.length,
          count2: plan.data.historicalPos.length,
        })}
      </p>
      <PlannedCreditPairs rows={plan.data.pairRows} />
      <PlannedTradingSetup setup={plan.data.tradingSetup} companyName={companyName} />
      {plan.data.heldReasons.length > 0 ? (
        <p className="text-sm text-destructive">
          {tNode("poimport.held", { heldReasons: plan.data.heldReasons.join("; ") })}
        </p>
      ) : (
        <p className="text-sm">{t("poimport.noParentPlanHolds")}</p>
      )}
      <p className="break-all text-xs">{tNode("poimport.planSha256", { digest: plan.digest })}</p>
      <Button
        type="button"
        variant="outline"
        onClick={() => {
          downloadJson(plan, "properties-parent-cutover-preview.json");
        }}
      >
        {t("poimport.downloadParentPreview")}
      </Button>
    </div>
  );
}
