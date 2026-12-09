import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiRequest } from "@/lib/queryClient";
import { API } from "./PropertiesIntercompanyPOImportTypes";
import { reviewedTestLandedTotal, type TestOtwReview } from "./PropertiesTestCutoverPanel";

export type HistoricalOtwCandidate = {
  containerId: number;
  containerNumber: string | null;
  scope: string;
  cost: string | null;
  companyId?: number;
};
type Mapping = {
  sourceSupplierId: number;
  action: "merge" | "create" | "hold";
  targetSupplierId: number | null;
  evidence: string;
};
type Preview = {
  digest: string;
  data: {
    propertiesCompanyId: number;
    erpCompanyId: number;
    baselineDigest: string;
    supplierPlanDigest: string;
    rows: Array<{
      containerId: number;
      destinationCompanyId: number;
      containerNumber: string | null;
      originalPoIds: number[];
      originalPoNumber: string | null;
      sourcePoNumber: string | null;
      cost: { landed: string } | null;
      capitalization: { mode: string; purchaseVoucherId: number; gitVoucherId: number | null } | null;
      periodicEvidence?: {
        purchaseVoucherId: number;
        supplierCredit: string;
        freightCredit: string;
        parentVoucherId?: number;
        parentReceivableAccountId?: number;
        needsExplicitParentProof?: boolean;
        localCorrectionVoucherIds?: number[];
      } | null;
      parentProofProposal?: {
        voucherId: number;
        receivableAccountId: number;
        localCorrectionVoucherIds?: number[];
      } | null;
      stock: Array<{
        propertiesStockItemId: number | null;
        historicalNameDiffers?: boolean;
        erpStockItemId: number;
        originalCode?: string;
        originalMasterName?: string;
        code: string;
        name: string;
        uom: string;
      }>;
      heldReasons: string[];
    }>;
    groupBridgeProjection?: {
      pairs: Array<{
        companyId: number;
        landed: string;
        erpClearingDelta: string;
        propertiesClearingDelta: string;
        propertiesReceivableDelta: string;
        erpPayableDelta: string;
      }>;
      containerCount: number;
      landedTotal: string;
      signedTransferTotal: string;
      erpClearingDelta: string;
      propertiesClearingDelta: string;
    } | null;
    retainedPartnerSuppliers?: Array<{ sourceSupplierId: number; partnerCompanyId: number; signedBalance: string }>;
    readyContainerIds: number[];
    groupHeldReasons: string[];
    heldSupplierIds: number[];
    landedTotal: string;
    markup: string;
    postingAuthorized: false;
  };
};

export function HistoricalOtwPreviewPanel(props: {
  companyId: number;
  erpCompanyId: number;
  asOf: string;
  baselineDigest: string;
  supplierPlanDigest: string;
  reason: string;
  mappings: Mapping[];
  candidates: HistoricalOtwCandidate[];
  onTestReview?: (value: TestOtwReview | null) => void;
}) {
  const [chosen, setChosen] = useState<number[]>([]);
  const [fullGroup, setFullGroup] = useState(false);
  const [retainedPartnerJson, setRetainedPartnerJson] = useState("[]");
  const [preservePo, setPreservePo] = useState(false);
  const [parentReview, setParentReview] = useState("");
  const [evidence, setEvidence] = useState<Record<number, string>>({});
  const [commonEvidence, setCommonEvidence] = useState("");
  const [parentProof, setParentProof] = useState<
    Record<
      number,
      {
        voucherId: string;
        receivableAccountId: string;
        evidence: string;
        localCorrectionVoucherIds: string;
        previousContainerNumber: string;
      }
    >
  >({});
  const [stockMappings, setStockMappings] = useState("[]");
  const updateParent = (
    id: number,
    key: "voucherId" | "receivableAccountId" | "evidence" | "localCorrectionVoucherIds" | "previousContainerNumber",
    value: string
  ) => {
    setParentProof((old) => ({
      ...old,
      [id]: {
        ...(old[id] ?? {
          voucherId: "",
          receivableAccountId: "",
          evidence: "",
          localCorrectionVoucherIds: "",
          previousContainerNumber: "",
        }),
        [key]: value,
      },
    }));
    clearPreview();
  };
  const [page, setPage] = useState(0);
  const [preview, setPreview] = useState<Preview | null>(null);
  const clearPreview = () => {
    setPreview(null);
    props.onTestReview?.(null);
  };
  const [error, setError] = useState("");
  const rows = props.candidates.filter((c) => c.scope === "otw-review" || c.scope === "mixed-or-closed-po");
  const pageRows = rows.slice(page * 50, (page + 1) * 50);
  const run = useMutation({
    mutationFn: async () => {
      const confirmations = rows
        .filter((c) => chosen.includes(c.containerId) && c.cost !== null)
        .map((c) => {
          const proof = parentProof[c.containerId];
          const hasProof = proof && Object.values(proof).some((v) => v.trim());
          if (
            hasProof &&
            (!Number.isSafeInteger(Number(proof.voucherId)) ||
              Number(proof.voucherId) <= 0 ||
              !Number.isSafeInteger(Number(proof.receivableAccountId)) ||
              Number(proof.receivableAccountId) <= 0 ||
              proof.evidence.trim().length < 8)
          )
            throw new Error("Complete the reviewed parent journal/account evidence or leave all three fields blank");
          const correctionIds = proof?.localCorrectionVoucherIds.trim()
            ? proof.localCorrectionVoucherIds.split(",").map((v) => Number(v.trim()))
            : [];
          if (
            correctionIds.length &&
            (correctionIds.length > 2 ||
              new Set(correctionIds).size !== correctionIds.length ||
              correctionIds.some((id) => !Number.isSafeInteger(id) || id <= 0))
          )
            throw new Error("Enter one or two distinct original correction voucher IDs separated by a comma");
          const previousNumber = proof?.previousContainerNumber.trim().toUpperCase();
          if (previousNumber && (!/^[A-Z]{4}\d{7}$/.test(previousNumber) || correctionIds.length !== 1))
            throw new Error("A reviewed previous container number requires one original correction voucher ID");
          return {
            containerId: c.containerId,
            cost: c.cost!,
            evidence: evidence[c.containerId] ?? "",
            ...(hasProof
              ? {
                  parentProof: {
                    voucherId: Number(proof.voucherId),
                    receivableAccountId: Number(proof.receivableAccountId),
                    evidence: proof.evidence.trim(),
                    ...(correctionIds.length ? { localCorrectionVoucherIds: correctionIds } : {}),
                    ...(previousNumber ? { previousContainerNumber: previousNumber } : {}),
                  },
                }
              : {}),
          };
        });
      const reviewed: unknown = JSON.parse(stockMappings);
      if (!Array.isArray(reviewed)) throw new Error("Reviewed stock mapping must be a JSON array");
      const retained: unknown = JSON.parse(retainedPartnerJson);
      if (!Array.isArray(retained)) throw new Error("Retained partner supplier decisions must be a JSON array");
      const request = {
        postingDate: props.asOf,
        baselineDigest: props.baselineDigest,
        reason: props.reason,
        mappings: props.mappings,
        containerIds: chosen,
        fullGroup,
        confirmations,
        stockMappings: reviewed,
        retainedPartnerSuppliers: retained,
        ...(preservePo ? { sourcePoNumberMode: "preserve-original-identities" } : {}),
        ...(parentReview.trim() ? { matchedParentEvidenceReview: parentReview.trim() } : {}),
      };
      const res = await apiRequest("POST", API + "/historical-otw-preview", {
        erpCompanyId: props.erpCompanyId,
        asOf: props.asOf,
        ...request,
      });
      const result = (await res.json()) as Preview;
      if (
        result.data.propertiesCompanyId !== props.companyId ||
        result.data.erpCompanyId !== props.erpCompanyId ||
        result.data.baselineDigest !== props.baselineDigest ||
        result.data.supplierPlanDigest !== props.supplierPlanDigest ||
        result.data.postingAuthorized !== false
      )
        throw new Error("Supplier or container plan changed; review again");
      return {
        result,
        review: {
          baselineDigest: props.baselineDigest,
          digest: result.digest,
          request,
          fullGroup,
          containerIds: [...chosen],
          landedTotal: reviewedTestLandedTotal(confirmations.map((c) => c.cost)),
        },
      };
    },
    onMutate: () => {
      setError("");
      clearPreview();
    },
    onSuccess: ({ result, review }) => {
      setPreview(result);
      props.onTestReview?.(review);
    },
    onError: (e: Error) => setError(e.message),
  });
  const toggle = (id: number) => {
    clearPreview();
    setChosen((old) => (old.includes(id) ? old.filter((x) => x !== id) : old.length < 200 ? [...old, id] : old));
  };
  const invalid = chosen.some(
    (id) => !rows.find((c) => c.containerId === id)?.cost || (evidence[id] ?? "").trim().length < 8
  );
  return (
    <section className="rounded-md border p-4 space-y-3" data-testid="properties-historical-otw-preview">
      <h3 className="font-semibold">Phase 4 — Transfer existing OTW containers at cost</h3>
      <p className="text-sm text-muted-foreground">
        Select up to 200 canonical containers. Original cost is not editable. Offloaded and sold containers stay in the
        original company. This is a preview, not a posting action.
      </p>
      <div className="flex flex-wrap gap-2 items-end">
        <Button
          type="button"
          variant="outline"
          disabled={run.isPending || !rows.length}
          onClick={() => {
            setChosen(rows.slice(0, 200).map((c) => c.containerId));
            clearPreview();
          }}
        >
          Select first 200 OTW candidates
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={run.isPending || !chosen.length}
          onClick={() => {
            setChosen([]);
            clearPreview();
          }}
        >
          Clear selection
        </Button>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={fullGroup}
            disabled={run.isPending}
            onChange={(e) => {
              setFullGroup(e.target.checked);
              clearPreview();
            }}
          />{" "}
          Require full group, including suppliers without OTW POs
        </label>
        <span className="text-sm">
          {chosen.length} selected / {rows.length} candidates · {props.candidates.length - rows.length} excluded or held
        </span>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex-1 text-sm">
          Common cost evidence (only when it covers every selected container)
          <input
            className="block w-full rounded-md border border-input bg-background p-2"
            value={commonEvidence}
            maxLength={2000}
            onChange={(e) => setCommonEvidence(e.target.value)}
            disabled={run.isPending}
          />
        </label>
        <Button
          variant="outline"
          type="button"
          disabled={run.isPending || !chosen.length || commonEvidence.trim().length < 8}
          onClick={() => {
            setEvidence((old) => ({ ...old, ...Object.fromEntries(chosen.map((id) => [id, commonEvidence.trim()])) }));
            clearPreview();
          }}
        >
          Apply evidence to selected
        </Button>
      </div>
      <label className="block text-sm">
        Explicit review of exact original parent evidence (optional; only after reviewing the Phase 2 journal download
        and the proposed matches below)
        <input
          className="block w-full rounded border bg-background p-2"
          value={parentReview}
          maxLength={2000}
          disabled={run.isPending}
          onChange={(e) => {
            setParentReview(e.target.value);
            clearPreview();
          }}
        />
      </label>
      <div className="overflow-x-auto">
        <Table mobileLayout="cards">
          <TableHeader>
            <TableRow>
              {[
                "Select",
                "Container",
                "Original company",
                "Scope",
                "Original landed USD",
                "Invoice/cost evidence",
                "Reviewed parent journal (if needed)",
              ].map((label) => (
                <TableHead key={label}>{label}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {pageRows.map((c) => (
              <TableRow key={c.containerId}>
                <TableCell>
                  <input
                    aria-label={"Select " + (c.containerNumber ?? c.containerId)}
                    type="checkbox"
                    checked={chosen.includes(c.containerId)}
                    disabled={run.isPending || (!chosen.includes(c.containerId) && chosen.length >= 200)}
                    onChange={() => toggle(c.containerId)}
                  />
                </TableCell>
                <TableCell>{c.containerNumber ?? "#" + c.containerId}</TableCell>
                <TableCell>{c.companyId ?? props.erpCompanyId}</TableCell>
                <TableCell>{c.scope}</TableCell>
                <TableCell>{c.cost ?? "Unresolved"}</TableCell>
                <TableCell>
                  <input
                    aria-label={"Cost evidence for " + (c.containerNumber ?? c.containerId)}
                    className="rounded-md border border-input bg-background p-2"
                    disabled={run.isPending || !chosen.includes(c.containerId)}
                    value={evidence[c.containerId] ?? ""}
                    maxLength={2000}
                    onChange={(e) => {
                      setEvidence((old) => ({ ...old, [c.containerId]: e.target.value }));
                      clearPreview();
                    }}
                  />
                </TableCell>
                <TableCell>
                  {c.companyId !== undefined && c.companyId !== props.erpCompanyId ? (
                    <div className="space-y-1 min-w-40">
                      {(
                        [
                          "voucherId",
                          "receivableAccountId",
                          "evidence",
                          "localCorrectionVoucherIds",
                          "previousContainerNumber",
                        ] as const
                      ).map((key) => (
                        <input
                          key={key}
                          aria-label={key + " for " + (c.containerNumber ?? c.containerId)}
                          placeholder={
                            key === "voucherId"
                              ? "Parent voucher ID"
                              : key === "receivableAccountId"
                                ? "Receivable account ID"
                                : key === "localCorrectionVoucherIds"
                                  ? "One or two correction IDs (optional)"
                                  : key === "previousContainerNumber"
                                    ? "Previous container number (if renamed)"
                                    : "Review evidence"
                          }
                          value={parentProof[c.containerId]?.[key] ?? ""}
                          disabled={run.isPending || !chosen.includes(c.containerId)}
                          maxLength={
                            key === "evidence"
                              ? 2000
                              : key === "localCorrectionVoucherIds"
                                ? 40
                                : key === "previousContainerNumber"
                                  ? 11
                                  : 10
                          }
                          className="block w-full rounded border bg-background p-1 text-xs"
                          onChange={(e) => updateParent(c.containerId, key, e.target.value)}
                        />
                      ))}
                    </div>
                  ) : (
                    "—"
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <div className="space-y-2 rounded border p-2 text-sm">
        <p>
          Keep original stock codes, aliases and groups. Conflicting Properties items require review; destination items
          are not renamed.
        </p>
        <label className="flex items-start gap-2">
          <input
            type="checkbox"
            checked={preservePo}
            disabled={run.isPending}
            onChange={(e) => {
              setPreservePo(e.target.checked);
              clearPreview();
            }}
          />{" "}
          Allocate distinct Properties-only references for reused PO numbers; keep original ERP numbers and invoice
          references.
        </label>
      </div>
      {fullGroup && (
        <details className="rounded border p-2">
          <summary className="font-medium text-sm">
            Explicitly retain separate settled supplier-partner history (optional)
          </summary>
          <p className="text-xs text-muted-foreground">
            Only use for a reviewed zero-balance supplier with no outstanding PO, whose separate partner company remains
            under the original parent. Keep its mapping on Hold. Default is no exclusions. JSON rows: sourceSupplierId,
            partnerCompanyId, evidence.
          </p>
          <textarea
            aria-label="Retained partner supplier decisions"
            className="w-full rounded border bg-background p-2 font-mono text-xs"
            rows={3}
            disabled={run.isPending}
            value={retainedPartnerJson}
            onChange={(e) => {
              setRetainedPartnerJson(e.target.value);
              clearPreview();
            }}
          />
        </details>
      )}
      <details className="rounded border p-2">
        <summary className="text-sm font-medium">Reviewed article mappings (optional)</summary>
        <p className="text-xs text-muted-foreground">
          Use the downloaded plan to identify conflicting original stock IDs. Supply documentary evidence for each
          reviewed mapping. Units cannot change. Leave [] to keep automatic exact-identity matching only.
        </p>
        <label className="block text-sm">
          Reviewed mappings JSON
          <textarea
            className="block w-full rounded border bg-background p-2 font-mono text-xs"
            rows={5}
            value={stockMappings}
            disabled={run.isPending}
            maxLength={5000000}
            onChange={(e) => {
              setStockMappings(e.target.value);
              clearPreview();
            }}
          />
        </label>
        <p className="break-all text-xs">
          Existing: sourceStockItemId, action=existing, targetStockItemId, evidence. New: sourceStockItemId,
          action=create, original code, name, evidence.
        </p>
      </details>
      <div className="flex gap-2 flex-wrap items-center">
        <Button
          type="button"
          variant="outline"
          disabled={run.isPending || page === 0}
          onClick={() => setPage((p) => p - 1)}
        >
          Previous
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={run.isPending || (page + 1) * 50 >= rows.length}
          onClick={() => setPage((p) => p + 1)}
        >
          Next
        </Button>
        <Button
          type="button"
          disabled={
            run.isPending ||
            !chosen.length ||
            invalid ||
            (parentReview.trim().length > 0 && parentReview.trim().length < 8)
          }
          onClick={() => run.mutate()}
        >
          {run.isPending ? "Verifying original POs…" : "Preview OTW resale"}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      {preview && (
        <>
          <p className="text-sm">
            Eligible for rehearsal: {preview.data.readyContainerIds.length} · Held:{" "}
            {preview.data.rows.length - preview.data.readyContainerIds.length} · Total landed cost USD{" "}
            {preview.data.landedTotal} · Markup 0
          </p>
          {!!preview.data.retainedPartnerSuppliers?.length && (
            <p className="text-sm">
              Reviewed separate zero-balance supplier identities retained:{" "}
              {preview.data.retainedPartnerSuppliers
                .map((r) => "#" + r.sourceSupplierId + " / partner #" + r.partnerCompanyId)
                .join(", ")}
              . No journal or identity transfer.
            </p>
          )}
          {preview.data.groupHeldReasons.length > 0 && (
            <p className="text-sm text-destructive">
              Full-group hold: {preview.data.groupHeldReasons.join("; ")}. Supplier IDs:{" "}
              {preview.data.heldSupplierIds.join(", ")}
            </p>
          )}
          {preview.data.groupBridgeProjection && (
            <div className="space-y-2 rounded border p-2">
              <p className="text-sm font-medium">Projected signed USD movements — eligible scope only, no postings</p>
              <p className="text-xs text-muted-foreground">
                Supplier transfer {preview.data.groupBridgeProjection.signedTransferTotal}; ERP clearing{" "}
                {preview.data.groupBridgeProjection.erpClearingDelta}; Properties clearing{" "}
                {preview.data.groupBridgeProjection.propertiesClearingDelta}. Nonzero balances require separate
                settlement review.
              </p>
              <div className="overflow-x-auto">
                <Table mobileLayout="cards">
                  <TableHeader>
                    <TableRow>
                      {[
                        "ERP company",
                        "Landed cost",
                        "ERP clearing",
                        "Properties clearing",
                        "Properties receivable",
                        "ERP payable",
                      ].map((s) => (
                        <TableHead key={s}>{s}</TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {preview.data.groupBridgeProjection.pairs.map((p) => (
                      <TableRow key={p.companyId}>
                        <TableCell>{p.companyId}</TableCell>
                        <TableCell>{p.landed}</TableCell>
                        <TableCell>{p.erpClearingDelta}</TableCell>
                        <TableCell>{p.propertiesClearingDelta}</TableCell>
                        <TableCell>{p.propertiesReceivableDelta}</TableCell>
                        <TableCell>{p.erpPayableDelta}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          )}
          <p className="break-all text-xs text-muted-foreground">Plan SHA-256: {preview.digest}</p>
          <div className="overflow-x-auto">
            <Table mobileLayout="cards">
              <TableHeader>
                <TableRow>
                  {[
                    "Container",
                    "Original company",
                    "Original PO IDs",
                    "Original accounting",
                    "Landed cost",
                    "Stock mapping",
                    "Review",
                  ].map((s) => (
                    <TableHead key={s}>{s}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {preview.data.rows.map((row) => (
                  <TableRow key={row.containerId}>
                    <TableCell>{row.containerNumber ?? row.containerId}</TableCell>
                    <TableCell>{row.destinationCompanyId}</TableCell>
                    <TableCell>
                      {row.originalPoIds.join(", ")}
                      <p className="text-xs">
                        {row.originalPoNumber}
                        {row.sourcePoNumber !== row.originalPoNumber ? " → " + row.sourcePoNumber : ""}
                      </p>
                    </TableCell>
                    <TableCell>
                      {row.capitalization
                        ? row.capitalization.mode + " / #" + row.capitalization.purchaseVoucherId
                        : row.periodicEvidence
                          ? `Periodic voucher #${row.periodicEvidence.purchaseVoucherId}; supplier ${row.periodicEvidence.supplierCredit}; freight ${row.periodicEvidence.freightCredit} (periodic rehearsal)`
                          : "Unresolved"}
                      {row.periodicEvidence?.parentVoucherId && (
                        <p className="text-xs">
                          Parent voucher #{row.periodicEvidence.parentVoucherId}; receivable #
                          {row.periodicEvidence.parentReceivableAccountId}
                          {row.periodicEvidence.needsExplicitParentProof ? " — review required" : ""}
                          {row.periodicEvidence.localCorrectionVoucherIds?.length
                            ? "; existing corrections " + row.periodicEvidence.localCorrectionVoucherIds.join(", ")
                            : ""}
                        </p>
                      )}
                      {row.parentProofProposal && (
                        <p className="text-xs">
                          Evidence candidate #{row.parentProofProposal.voucherId} / account #
                          {row.parentProofProposal.receivableAccountId}
                          {row.parentProofProposal.localCorrectionVoucherIds?.length
                            ? "; corrections " + row.parentProofProposal.localCorrectionVoucherIds.join(", ")
                            : ""}
                        </p>
                      )}
                    </TableCell>
                    <TableCell>{row.cost?.landed ?? "—"}</TableCell>
                    <TableCell>
                      {row.stock.filter((s) => s.propertiesStockItemId === null).length} new / {row.stock.length}{" "}
                      original lines · {row.stock.filter((s) => s.historicalNameDiffers).length} historical descriptions
                      preserved
                    </TableCell>
                    <TableCell>
                      {row.heldReasons.length ? row.heldReasons.join("; ") : "Eligible for isolated rehearsal only"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <Button
            variant="outline"
            type="button"
            onClick={() => {
              const url = URL.createObjectURL(
                new Blob([JSON.stringify(preview, null, 2)], { type: "application/json" })
              );
              const a = document.createElement("a");
              a.href = url;
              a.download = "historical-otw-preview-" + props.erpCompanyId + ".json";
              a.click();
              URL.revokeObjectURL(url);
            }}
          >
            Download OTW transfer plan
          </Button>
        </>
      )}
    </section>
  );
}
