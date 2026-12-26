import { ErrorText } from "@/components/error-help/ErrorText";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ReportLayoutEditor } from "@/components/report-builder/ReportLayoutEditor";
import { ReportHistoryPanel } from "@/components/report-builder/ReportHistoryPanel";
import type { OpenTemplate, TemplateSummary } from "@/components/report-builder/reportBuilderApi";
import {
  usePilotWorkspace,
  type PilotCatalog,
  type PilotWorkspaceState,
} from "@/components/report-builder/usePilotWorkspace";
import { useCompany } from "@/contexts/CompanyContext";
import { Link } from "wouter";
import { PageHeader } from "@/components/PageHeader";
import { isReportPilotRole } from "@shared/reportBuilder/pilotRoles";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { reportBuilderCatalog } from "@/i18n/catalog/report-builder";
export default function ReportBuilderPilotPage({ actorId }: { actorId: string }) {
  const { t } = useModuleTranslation(reportBuilderCatalog);
  const { selectedCompany } = useCompany();
  if (!selectedCompany || !isReportPilotRole(selectedCompany.role))
    return <p className="p-4">{t("report-builder.reportBuilderPilotUnavailable")}</p>;
  return <PilotWorkspace key={actorId + ":" + selectedCompany.id} actorId={actorId} companyId={selectedCompany.id} />;
}
function TemplateCreateControls({ w }: { w: PilotWorkspaceState }) {
  const { t } = useModuleTranslation(reportBuilderCatalog);
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Input
          aria-label={t("report-builder.reportTemplateName")}
          className="max-w-sm"
          value={w.name}
          maxLength={200}
          onChange={(e) => w.setName(e.target.value)}
        />
        <Button type="button" disabled={!w.name.trim()} onClick={w.createBlank}>
          {t("report-builder.createBlankTemplate")}
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="file"
          accept=".xlsx"
          aria-label={t("report-builder.excelTemplate")}
          className="max-w-sm"
          onChange={(e) => w.setFile(e.target.files?.[0] ?? null)}
        />
        <Button type="button" variant="outline" disabled={!w.name.trim() || !w.file} onClick={w.importTemplate}>
          {t("report-builder.importExcelTemplate")}
        </Button>
      </div>
    </>
  );
}
function TemplateRow({ row, w }: { row: TemplateSummary; w: PilotWorkspaceState }) {
  const { t } = useModuleTranslation(reportBuilderCatalog);
  return (
    <div className="flex flex-wrap items-center gap-2 rounded border p-3">
      <span className="flex-1">
        {row.name} · {row.archived ? t("report-builder.archived") : t("report-builder.active")}
      </span>
      <Button type="button" variant="outline" onClick={() => void w.work.run(() => w.editor.open(row.id))}>
        {t("report-builder.open")}
      </Button>
      <Button type="button" variant="outline" onClick={() => w.list.archiveRow(row)}>
        {row.archived ? t("report-builder.restore") : t("report-builder.archive")}
      </Button>
    </div>
  );
}
function TemplateListView({ w }: { w: PilotWorkspaceState }) {
  const { t } = useModuleTranslation(reportBuilderCatalog);
  const { list, work } = w;
  const { next } = list;
  return (
    <fieldset disabled={work.busy} className="space-y-4">
      <TemplateCreateControls w={w} />
      <label className="block">
        <input type="checkbox" checked={list.archived} onChange={(e) => list.toggleArchived(e.target.checked)} />{" "}
        {t("report-builder.archivedTemplates")}
      </label>
      <Button type="button" variant="outline" onClick={() => void work.run(() => list.refresh())}>
        {t("report-builder.refreshTemplates")}
      </Button>
      {next && (
        <Button type="button" variant="outline" onClick={() => void work.run(() => list.refresh(list.archived, next))}>
          {t("report-builder.nextTemplates")}
        </Button>
      )}
      {list.rows.map((row) => (
        <TemplateRow key={row.id} row={row} w={w} />
      ))}
      <ReportHistoryPanel adapter={w.api.history} disabled={work.busy} />
    </fieldset>
  );
}
function OpenedTemplateView({
  w,
  opened,
  catalog,
  actorId,
  companyId,
}: {
  w: PilotWorkspaceState;
  opened: OpenTemplate;
  catalog: PilotCatalog;
  actorId: string;
  companyId: number;
}) {
  const { t } = useModuleTranslation(reportBuilderCatalog);
  const { api, editor, work } = w;
  const { versions, inspection } = editor;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" disabled={work.busy} onClick={w.leaveEditor}>
          {t("report-builder.backToTemplates")}
        </Button>
        <h2 className="font-medium">{opened.template.name}</h2>
        <select
          aria-label={t("report-builder.templateVersion")}
          className="rounded border bg-background p-2"
          value={opened.version.id}
          disabled={work.busy}
          onChange={(e) => editor.changeVersion(opened.template.id, e.target.value)}
        >
          {versions.map((v) => (
            <option key={v.id} value={v.id}>
              {t("report-builder.version2", { versionNo: v.versionNo, state: v.state })}
            </option>
          ))}
        </select>
      </div>
      {inspection !== null && (
        <details className="rounded border p-2">
          <summary>{t("report-builder.privateImportedWorkbookInspect")}</summary>
          <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-all text-xs">
            {JSON.stringify(inspection, null, 2)}
          </pre>
        </details>
      )}
      <ReportLayoutEditor
        key={editor.start.session}
        templateId={opened.template.id}
        latestVersionId={editor.start.versionId}
        initialDefinition={opened.definition}
        sourceArtifactId={opened.sourceArtifactId}
        sessionScopeKey={actorId + ":" + companyId}
        readOnly={opened.template.archived || versions[0]?.id !== opened.version.id}
        published={catalog.validatedOutputEnabled === true && opened.version.state === "published"}
        canPublish={catalog.validatedOutputEnabled === true}
        onPublished={(id) => void work.run(() => editor.open(opened.template.id, id))}
        mappingCatalog={catalog}
        mappingAdapter={api.mapping}
        previewAdapter={api.preview}
        historyAdapter={api.history}
        scheduleAdapter={api.schedules}
        deliveryAdapter={api.delivery}
        onSave={editor.saveDraft}
      />
    </>
  );
}
function PilotWorkspace({ actorId, companyId }: { actorId: string; companyId: number }) {
  const { t } = useModuleTranslation(reportBuilderCatalog);
  const w = usePilotWorkspace(companyId);
  const { catalog } = w;
  const { opened } = w.editor;
  const { busy, error } = w.work;
  return (
    <main className="w-full min-w-0 max-w-full space-y-4 p-4">
      <PageHeader title={t("report-builder.reportBuilderRestrictedPilot")} showBackButton={false}>
        <Link href="/" className="text-sm underline">
          {t("report-builder.returnToErp")}
        </Link>
      </PageHeader>
      <p className="text-sm text-muted-foreground">{t("report-builder.draftDesignAndPreview")}</p>
      {!catalog && (
        <Button type="button" disabled={busy} onClick={w.openWorkspace}>
          {t("report-builder.openAuthorizedWorkspace")}
        </Button>
      )}
      {catalog &&
        (!opened ? (
          <TemplateListView w={w} />
        ) : (
          <OpenedTemplateView w={w} opened={opened} catalog={catalog} actorId={actorId} companyId={companyId} />
        ))}
      {busy && <p role="status">{t("report-builder.working")}</p>}
      {error && (
        <ErrorText role="alert" className="text-destructive">
          {error}
        </ErrorText>
      )}
    </main>
  );
}
