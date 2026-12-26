import { ErrorText } from "@/components/error-help/ErrorText";
// Extracted from ./PropertiesQuickCutoverReview.tsx: presentational review sections.
import type { Dispatch, SetStateAction } from "react";
import { Button } from "@/components/ui/button";
import {
  emptyProof,
  keyFor,
  proofFields,
  proofLabels,
  saveJson,
  type Baseline,
  type Candidate,
  type CompactPreview,
  type Draft,
  type Supplier,
} from "./propertiesQuickCutoverModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { poimportCatalog } from "@/i18n/catalog/poimport";

/** Saves the evidence of the review as a file. */
function DownloadReviewEvidenceButton({ baseline }: { baseline: Baseline }) {
  const { t } = useModuleTranslation(poimportCatalog);
  return (
    <Button
      variant="outline"
      type="button"
      size="sm"
      onClick={() => saveJson("properties-compact-review-evidence.json", baseline)}
    >
      {t("poimport.downloadReviewEvidence")}
    </Button>
  );
}

export function QuickCutoverEvidenceDetails({
  baseline,
  data,
  suppliers,
  name,
}: {
  baseline: Baseline;
  data: Baseline["data"];
  suppliers: Supplier[];
  name: (id: number) => string;
}) {
  const { t, tNode } = useModuleTranslation(poimportCatalog);
  return (
    <>
      <details className="rounded border p-2">
        <summary className="cursor-pointer text-sm font-medium">
          {tNode("poimport.supplierDecisionsAndOriginal", { count: suppliers.length })}
        </summary>
        <div className="max-h-64 overflow-auto text-sm">
          {suppliers.map((s) => (
            <p key={s.sourceSupplierId}>
              {s.sourceName} #{s.sourceSupplierId} · {s.signedClosing ?? t("poimport.unresolved")} ·{" "}
              {s.proposedAction === "create" ? t("poimport.createSeparately") : t("poimport.hold")}{" "}
              {s.identityReviewReasons.join("; ")} {s.financialHolds.join("; ")}
            </p>
          ))}
          {data.phase2Review.creditReview.map((r) => {
            const b = data.creditBalances.find((x) => x.companyId === r.companyId);
            return (
              <p key={r.companyId}>
                {tNode("poimport.childFormerParent", {
                  name: name(r.companyId),
                  childCreditAccountId: r.childCreditAccountId ?? "—",
                  childBalance: b?.childBalance ?? "—",
                  originalParentReceivableAccountId: r.originalParentReceivableAccountId ?? "—",
                  parentBalance: b?.parentBalance ?? "—",
                  heldReasons: r.heldReasons.join("; "),
                })}
              </p>
            );
          })}
        </div>
        <DownloadReviewEvidenceButton baseline={baseline} />
      </details>
      <details className="rounded border p-2">
        <summary className="cursor-pointer text-sm font-medium">
          {tNode("poimport.otwCostsAndOriginal", { count: data.containers.length })}
        </summary>
        <div className="max-h-64 overflow-auto text-sm">
          {data.containers.map((c) => {
            const p = data.phase2Review.parentReview.find((r) => r.containerId === c.containerId);
            return (
              <p key={c.containerId}>
                {tNode("poimport.usd", {
                  containerNumber: c.containerNumber,
                  name: name(c.companyId),
                  cost: c.cost ?? t("poimport.unresolved"),
                  value: p ? "· Parent journal #" + (p.parentVoucherId ?? "unresolved") : "",
                  heldReasons: p?.heldReasons.join("; "),
                })}
              </p>
            );
          })}
        </div>
        <p className="text-xs text-muted-foreground">{t("poimport.useDetailedReviewFor")}</p>
      </details>
    </>
  );
}

export function QuickCutoverExceptions({
  draft,
  busy,
  visibleExceptions,
  exceptionCandidates,
  name,
  edit,
  setExtra,
}: {
  draft: Draft;
  busy: boolean;
  visibleExceptions: Candidate[];
  exceptionCandidates: Candidate[];
  name: (id: number) => string;
  edit: (patch: Partial<Draft>) => void;
  setExtra: Dispatch<SetStateAction<string[]>>;
}) {
  const { t } = useModuleTranslation(poimportCatalog);
  return (
    <div className="space-y-2">
      <h4 className="font-medium text-sm">{t("poimport.exceptionsOnly")}</h4>
      {!visibleExceptions.length && (
        <p className="text-sm text-muted-foreground">{t("poimport.noManualParentJournal")}</p>
      )}
      {visibleExceptions.map((c) => (
        <QuickCutoverExceptionCard
          key={keyFor(c)}
          c={c}
          draft={draft}
          busy={busy}
          name={name}
          edit={edit}
          setExtra={setExtra}
        />
      ))}
      <label className="text-sm">
        {t("poimport.addAnotherParentJournal")}
        <select
          value=""
          className="ms-2 max-w-full rounded border bg-background p-2"
          disabled={busy}
          onChange={(e) => {
            if (e.target.value) setExtra((old) => [...new Set([...old, e.target.value])]);
          }}
        >
          <option value="">{t("poimport.chooseContainerOptional")}</option>
          {exceptionCandidates
            .filter((c) => !visibleExceptions.some((v) => v.containerId === c.containerId))
            .map((c) => (
              <option key={keyFor(c)} value={keyFor(c)}>
                {c.containerNumber} — {name(c.companyId)}
              </option>
            ))}
        </select>
      </label>
    </div>
  );
}

export function QuickCutoverPreviewSummary({ v, clear }: { v: CompactPreview; clear: boolean }) {
  const { t, tNode } = useModuleTranslation(poimportCatalog);
  return (
    <div className="space-y-2 rounded border p-3 text-sm">
      <p className="font-medium">
        {clear ? t("poimport.allNonProvisioningReview") : t("poimport.reviewHoldsRequireAttention")}
      </p>
      <p>
        {tNode("poimport.containersSupplierIdentitiesTo", {
          count: v.containerIds.length,
          supplierCount: v.supplierCount,
          signedSupplierTotal: v.signedSupplierTotal,
        })}
      </p>
      <p>
        {tNode("poimport.proposedDedicatedSetupTrading", {
          ledgers: v.plannedSetup.ledgers,
          suppliers: v.plannedSetup.suppliers,
          relationships: v.plannedSetup.relationships,
        })}
      </p>
      {!!v.retainedPartnerSuppliers.length && (
        <p>
          {t("poimport.confirmedRetainedSupplierIdent")}{" "}
          {v.retainedPartnerSuppliers.map((r) => "#" + r.sourceSupplierId).join(", ")}
        </p>
      )}
      {!!v.heldSupplierIds.length && (
        <ErrorText role="alert" className="text-destructive">
          {tNode("poimport.heldSupplierIds", { heldSupplierIds: v.heldSupplierIds.join(", ") })}
        </ErrorText>
      )}
      {[...v.groupHolds, ...v.parentHolds].map((h, i) => (
        <p key={i} className="text-destructive">
          {h}
        </p>
      ))}
      {v.heldContainers.map((h) => (
        <p key={h.containerId} className="text-destructive">
          {h.containerNumber ?? h.containerId}: {h.reasons.join("; ")}
        </p>
      ))}
      <details>
        <summary className="cursor-pointer">{t("poimport.exactReviewedAccountPairs")}</summary>
        {v.pairRows.map((r) => (
          <p key={r.companyId}>
            {r.companyName}: #{r.oldCreditAccountId ?? "—"} ({r.oldCreditBalance ?? "—"}) ↔ #
            {r.oldParentReceivableAccountId ?? "—"} ({r.oldParentReceivableBalance ?? "—"})
          </p>
        ))}
      </details>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => saveJson("properties-quick-review-plan.json", v)}
      >
        {t("poimport.downloadReviewSummary")}
      </Button>
    </div>
  );
}

function QuickCutoverExceptionCard({
  c,
  draft,
  busy,
  name,
  edit,
  setExtra,
}: {
  c: Candidate;
  draft: Draft;
  busy: boolean;
  name: (id: number) => string;
  edit: (patch: Partial<Draft>) => void;
  setExtra: Dispatch<SetStateAction<string[]>>;
}) {
  const { t, tNode } = useModuleTranslation(poimportCatalog);
  const key = keyFor(c),
    p = draft.proofs[key] ?? emptyProof;
  return (
    <div className="rounded border p-3 space-y-2">
      <p className="text-sm font-medium">
        {tNode("poimport.po", {
          containerNumber: c.containerNumber,
          name: name(c.companyId),
          poIds: c.poIds.join(", "),
        })}
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        {proofFields.map((f) => (
          <label className={"text-xs " + (f === "evidence" ? "sm:col-span-2" : "")} key={f}>
            {proofLabels[f]}
            <input
              className="block w-full rounded border bg-background p-2 text-sm"
              value={p[f]}
              disabled={busy}
              maxLength={f === "evidence" ? 2000 : f === "previousNumber" ? 11 : 40}
              onChange={(e) => edit({ proofs: { ...draft.proofs, [key]: { ...p, [f]: e.target.value } } })}
            />
          </label>
        ))}
      </div>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={busy}
        onClick={() => {
          const proofs = { ...draft.proofs };
          delete proofs[key];
          edit({ proofs });
          setExtra((old) => old.filter((x) => x !== key));
        }}
      >
        {t("poimport.clearException")}
      </Button>
    </div>
  );
}
