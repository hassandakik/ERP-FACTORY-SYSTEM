import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/queryClient";
import { API } from "./PropertiesIntercompanyPOImportTypes";
import type { TestParentReview } from "./PropertiesTestCutoverPanel";
import { downloadJson } from "@/lib/downloadBlob";

type Company = {
  id: number;
  name: string;
  companyType: string;
  active: boolean;
  baseCurrency: string | null;
  parentCompanyId: number | null;
};
type Ledger = {
  id: number;
  companyId: number;
  name: string;
  accountType: string;
  active: boolean;
  deletedAt: unknown;
  openingBalance: string | null;
};
type Decision = { action: "keep" | "reparent" | ""; evidence: string; receivableId: string; creditEvidence: string };
type Plan = {
  digest: string;
  data: {
    baselineDigest: string;
    productionActivationAuthorized: false;
    financialPostingAuthorized: false;
    heldReasons: string[];
    outstandingOtwContainerIds: number[];
    topology: { globalParentBefore: string; globalParentAfter: string; enrolledCompanyIds: number[] };
    pairRows: Array<{
      companyId: number;
      companyName: string;
      oldCreditAccountId: number | null;
      oldParentReceivableAccountId: number | null;
      oldCreditBalance: string | null;
      oldParentReceivableBalance: string | null;
      relationshipId: number | null;
      newCreditPair: { childCode: string; parentCode: string; openingBalance: string };
      heldReasons: string[];
    }>;
    historicalPos: Array<{ status: string }>;
    tradingSetup: {
      digest: string;
      data: {
        counts: { ledgers: number; suppliers: number; relationships: number };
        heldReasons: string[];
        ledgers: Array<{ companyId: number; code: string; name: string; accountType: string; openingBalance: string }>;
        pairs: Array<{ companyId: number; partner: { code: string; name: string } }>;
      };
    };
  };
};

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
  topology: Company[];
  settings: Array<{ companyId: number; parentCreditAccountId: number | null }>;
  ledgers: Ledger[];
  onTestReview?: (value: TestParentReview | null) => void;
}) {
  const children = topology.filter((c) => c.parentCompanyId === formerParentId && c.id !== propertiesId);
  const [decisions, setDecisions] = useState<Record<number, Decision>>({});
  const [plan, setPlan] = useState<Plan | null>(null);
  const empty: Decision = { action: "", evidence: "", receivableId: "", creditEvidence: "" };
  const change = (id: number, patch: Partial<Decision>) => {
    setPlan(null);
    onTestReview?.(null);
    setDecisions((old) => ({ ...old, [id]: { ...(old[id] ?? empty), ...patch } }));
  };
  const oldCredit = (id: number) => settings.find((s) => s.companyId === id)?.parentCreditAccountId ?? null;
  const parentAccounts = ledgers.filter(
    (a) => a.companyId === formerParentId && a.active && !a.deletedAt && /asset|intercompany/i.test(a.accountType)
  );
  const complete = children.every((c) => {
    const d = decisions[c.id];
    return (
      d?.action &&
      d.evidence.trim().length >= 8 &&
      (d.action !== "reparent" ||
        oldCredit(c.id) === null ||
        (Number(d.receivableId) > 0 && d.creditEvidence.trim().length >= 8))
    );
  });
  const preview = useMutation({
    mutationFn: async () => {
      const request = {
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
      const response = await apiRequest("POST", API + "/parent-cutover-preview", {
        erpCompanyId: formerParentId,
        asOf,
        ...request,
      });
      const result = (await response.json()) as Plan;
      if (
        result.data.baselineDigest !== baselineDigest ||
        result.data.productionActivationAuthorized !== false ||
        result.data.financialPostingAuthorized !== false
      )
        throw new Error("Unexpected or stale cutover preview");
      return {
        result,
        review: {
          baselineDigest,
          digest: result.digest,
          provisioningDigest: result.data.tradingSetup.digest,
          request,
          containerIds: result.data.outstandingOtwContainerIds,
        },
      };
    },
    onMutate: () => {
      setPlan(null);
      onTestReview?.(null);
    },
    onSuccess: ({ result, review }) => {
      setPlan(result);
      onTestReview?.(review);
    },
  });
  const name = (id: number) => topology.find((c) => c.id === id)?.name ?? String(id);
  return (
    <section className="space-y-3 rounded-md border p-4" data-testid="properties-parent-cutover-preview">
      <h3 className="font-semibold">Phase 5 — Parent and future purchasing review</h3>
      <p className="text-sm">
        {name(formerParentId)} → {name(propertiesId)}. This is a read-only plan; no company settings, accounts or
        journals will change.
      </p>
      <p className="text-sm text-muted-foreground">
        Review every former child. Retain non-ERP companies separately; identify the original parent receivable from
        actual accounting evidence. New parent accounts have zero opening balances.
      </p>
      {children.map((c) => {
        const d = decisions[c.id] ?? empty;
        return (
          <div key={c.id} className="space-y-2 rounded border p-3">
            <p className="font-medium">
              {c.name} (#{c.id}, {c.companyType}
              {!c.active ? ", inactive" : ""})
            </p>
            <label className="block text-sm">
              Relationship decision
              <select
                className="ms-2 rounded border bg-background p-2"
                value={d.action}
                disabled={preview.isPending}
                onChange={(e) => change(c.id, { action: e.target.value as Decision["action"] })}
              >
                <option value="">Unreviewed</option>
                <option value="keep">Keep original parent</option>
                {c.active && c.companyType === "erp" && c.baseCurrency === "USD" && (
                  <option value="reparent">Move to Properties</option>
                )}
              </select>
            </label>
            <label className="block text-sm">
              Decision evidence
              <input
                className="block w-full rounded border bg-background p-2"
                value={d.evidence}
                maxLength={2000}
                disabled={preview.isPending}
                onChange={(e) => change(c.id, { evidence: e.target.value })}
              />
            </label>
            {d.action === "reparent" && oldCredit(c.id) !== null && (
              <>
                <p className="text-sm">Original child credit: #{oldCredit(c.id)} (preserved)</p>
                <label className="block text-sm">
                  Verified original parent receivable
                  <select
                    className="block w-full rounded border bg-background p-2"
                    value={d.receivableId}
                    disabled={preview.isPending}
                    onChange={(e) => change(c.id, { receivableId: e.target.value })}
                  >
                    <option value="">Select from original parent</option>
                    {parentAccounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        #{a.id} — {a.name} (opening {a.openingBalance ?? "0"})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-sm">
                  Credit-pair evidence
                  <input
                    className="block w-full rounded border bg-background p-2"
                    value={d.creditEvidence}
                    maxLength={2000}
                    disabled={preview.isPending}
                    onChange={(e) => change(c.id, { creditEvidence: e.target.value })}
                  />
                </label>
              </>
            )}
          </div>
        );
      })}
      <Button type="button" disabled={!complete || preview.isPending} onClick={() => preview.mutate()}>
        {preview.isPending ? "Checking parent plan…" : "Preview parent cutover"}
      </Button>
      {preview.error && (
        <p role="alert" className="text-destructive text-sm">
          {preview.error.message} <ErrorHelpButton />
        </p>
      )}
      {plan && (
        <div className="space-y-2 rounded border p-3">
          <p className="font-medium">
            Planned purchasing companies: {plan.data.topology.enrolledCompanyIds.map(name).join(", ")}
          </p>
          <p className="text-sm">
            Global parent: #{plan.data.topology.globalParentBefore} → #{plan.data.topology.globalParentAfter}.
            Outstanding OTW: {plan.data.outstandingOtwContainerIds.length}. Original PO references:{" "}
            {plan.data.historicalPos.length}.
          </p>
          {plan.data.pairRows.map((row) => (
            <div key={row.companyId} className="border-t pt-2 text-sm">
              <p>
                {row.companyName}: old credit #{row.oldCreditAccountId ?? "none"} (
                {row.oldCreditBalance ?? "unverified"}), old receivable #{row.oldParentReceivableAccountId ?? "none"} (
                {row.oldParentReceivableBalance ?? "unverified"})
              </p>
              <p>
                New {row.newCreditPair.childCode} / {row.newCreditPair.parentCode} — opening{" "}
                {row.newCreditPair.openingBalance}
              </p>
              <p>Trading relationship: {row.relationshipId ?? "not configured"}</p>
            </div>
          ))}
          <details className="rounded border p-3">
            <summary className="font-medium">Dedicated trading setup (read-only)</summary>
            <p className="text-sm">
              {plan.data.tradingSetup.data.counts.ledgers} proposed zero-opening ledgers,{" "}
              {plan.data.tradingSetup.data.counts.suppliers} partner suppliers,{" "}
              {plan.data.tradingSetup.data.counts.relationships} relationships. Existing masters will not be repurposed.
            </p>
            {plan.data.tradingSetup.data.ledgers.map((a) => (
              <p key={a.companyId + ":" + a.code} className="text-xs">
                {name(a.companyId)} · {a.code} · {a.name} · {a.accountType} · {a.openingBalance}
              </p>
            ))}
            {plan.data.tradingSetup.data.pairs.map((p) => (
              <p key={p.companyId} className="text-xs">
                {name(p.companyId)} partner supplier: {p.partner.code} / {p.partner.name}
              </p>
            ))}
            {plan.data.tradingSetup.data.heldReasons.length > 0 && (
              <p className="text-sm text-destructive">
                Dedicated setup holds (existing configured pairs must be reviewed instead):{" "}
                {plan.data.tradingSetup.data.heldReasons.join("; ")}
              </p>
            )}
            <p className="break-all text-xs">Setup SHA-256: {plan.data.tradingSetup.digest}</p>
          </details>
          {plan.data.heldReasons.length > 0 ? (
            <p className="text-sm text-destructive">Held: {plan.data.heldReasons.join("; ")}</p>
          ) : (
            <p className="text-sm">
              No parent-plan holds. Full Phase 4 rehearsal and independent accounting certification still required.
            </p>
          )}
          <p className="break-all text-xs">Plan SHA-256: {plan.digest}</p>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              downloadJson(plan, "properties-parent-cutover-preview.json");
            }}
          >
            Download parent preview
          </Button>
        </div>
      )}
    </section>
  );
}
