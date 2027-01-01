/** One line per old supplier: what it may match, what becomes of it, and the evidence. */
import { useClientTablePagination } from "@/hooks/use-client-table-pagination";
import { PaginationBar } from "@/components/PaginationBar";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { signed, type CutoverBaseline } from "./PropertiesCutoverAuditTypes";
import { type PropertiesCutoverAuditState } from "./usePropertiesCutoverAudit";

import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { poimportCatalog } from "@/i18n/catalog/poimport";

const SUPPLIERS_PER_STEP = 50;

type SupplierRow = CutoverBaseline["data"]["analysis"]["supplierRows"][number];

/** Hold the supplier, create it in Properties, or join it to one already there. */
function MappingDecision({
  row,
  audit,
  targets,
  heldOnly,
}: {
  row: SupplierRow;
  audit: PropertiesCutoverAuditState;
  targets: CutoverBaseline["data"]["documents"]["supplierMasters"];
  heldOnly: boolean;
}) {
  const { t } = useModuleTranslation(poimportCatalog);
  const mapping = audit.draft[row.supplierId];
  return (
    <select
      aria-label={t("poimport.mappingFor", { name: String(row.name) })}
      className="max-w-56 rounded-md border border-input bg-background p-2"
      disabled={audit.busy}
      value={mapping?.action === "merge" ? `merge:${mapping.targetSupplierId}` : (mapping?.action ?? "")}
      onChange={(e) => audit.setMapping(row.supplierId, e.target.value)}
    >
      <option value="">{t("poimport.unreviewed")}</option>
      <option value="hold">{t("poimport.hold")}</option>
      {!heldOnly && (
        <>
          <option value="create">{t("poimport.createSupplier")}</option>
          {targets.map((s) => (
            <option key={s.id} value={`merge:${s.id}`}>
              {t("poimport.merge", { code: String(s.code ?? ""), name: String(s.name ?? "") })}
            </option>
          ))}
        </>
      )}
    </select>
  );
}

function MappingEvidence({ row, audit }: { row: SupplierRow; audit: PropertiesCutoverAuditState }) {
  const { t } = useModuleTranslation(poimportCatalog);
  const { draft, busy } = audit;
  return (
    <input
      aria-label={t("poimport.evidenceFor", { name: String(row.name) })}
      className="rounded-md border border-input bg-background p-2"
      disabled={!draft[row.supplierId] || busy}
      maxLength={1000}
      value={draft[row.supplierId]?.evidence ?? ""}
      onChange={(e) => audit.setEvidence(row.supplierId, e.target.value)}
    />
  );
}

export function SupplierMappingTable({
  audit,
  baseline,
  rows,
  companyId,
}: {
  audit: PropertiesCutoverAuditState;
  baseline: CutoverBaseline;
  rows: SupplierRow[];
  companyId: number;
}) {
  const { t } = useModuleTranslation(poimportCatalog);
  const paging = useClientTablePagination(rows.length, SUPPLIERS_PER_STEP);
  const targets = baseline.data.documents.supplierMasters.filter(
    (s) => s.companyId === companyId && s.active && !s.deleted
  );
  const allSource = new Map(baseline.data.documents.supplierMasters.map((s) => [s.id, s]));
  const heldOnly = (row: SupplierRow) =>
    baseline.data.analysis.internalSupplierIds.includes(row.supplierId) || allSource.get(row.supplierId)?.deleted;
  const columns: DataTableColumn<SupplierRow>[] = [
    {
      id: "supplier",
      header: t("poimport.sourceSupplierHeading"),
      cell: (row) => `${row.code} — ${row.name}${heldOnly(row) ? ` ${t("poimport.holdForSeparateReview")}` : ""}`,
    },
    { id: "balance", header: t("poimport.groupBalance"), cell: (row) => signed(row.total) },
    {
      id: "candidates",
      header: t("poimport.candidateIds"),
      cell: (row) =>
        row.matchCandidates
          .map((m) =>
            m.conflictingTaxIds
              ? t("poimport.taxConflict", { supplierId: m.supplierId, reason: m.reason })
              : `#${m.supplierId}: ${m.reason}`
          )
          .join("; ") || t("poimport.none2"),
    },
    {
      id: "decision",
      header: t("poimport.decision"),
      phone: "wide",
      cell: (row) => <MappingDecision row={row} audit={audit} targets={targets} heldOnly={!!heldOnly(row)} />,
    },
    {
      id: "evidence",
      header: t("poimport.evidenceReference"),
      phone: "wide",
      cell: (row) => <MappingEvidence row={row} audit={audit} />,
    },
  ];
  return (
    <>
      <DataTable
        columns={columns}
        rows={paging.paginate(rows)}
        totalRows={rows}
        rowKey={(row) => row.supplierId}
        emptyMessage=""
      />
      <PaginationBar
        page={paging.page}
        totalPages={paging.totalPages}
        total={rows.length}
        pageSize={SUPPLIERS_PER_STEP}
        noun={t("poimport.suppliers")}
        onPageChange={paging.setPage}
      />
    </>
  );
}
