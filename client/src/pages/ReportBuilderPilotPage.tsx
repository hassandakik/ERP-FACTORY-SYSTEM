import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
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
export default function ReportBuilderPilotPage({ actorId }: { actorId: string }) {
  const { selectedCompany } = useCompany();
  if (!selectedCompany || !isReportPilotRole(selectedCompany.role))
    return <p className="p-4">Report Builder pilot unavailable.</p>;
  return <PilotWorkspace key={actorId + ":" + selectedCompany.id} actorId={actorId} companyId={selectedCompany.id} />;
}
function TemplateCreateControls({ w }: { w: PilotWorkspaceState }) {
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Input
          aria-label="Report template name"
          className="max-w-sm"
          value={w.name}
          maxLength={200}
          onChange={(e) => w.setName(e.target.value)}
        />
        <Button type="button" disabled={!w.name.trim()} onClick={w.createBlank}>
          Create blank template
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="file"
          accept=".xlsx"
          aria-label="Excel template"
          className="max-w-sm"
          onChange={(e) => w.setFile(e.target.files?.[0] ?? null)}
        />
        <Button type="button" variant="outline" disabled={!w.name.trim() || !w.file} onClick={w.importTemplate}>
          Import Excel template
        </Button>
      </div>
    </>
  );
}
function TemplateRow({ row, w }: { row: TemplateSummary; w: PilotWorkspaceState }) {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded border p-3">
      <span className="flex-1">
        {row.name} · {row.archived ? "Archived" : "Active"}
      </span>
      <Button type="button" variant="outline" onClick={() => void w.work.run(() => w.editor.open(row.id))}>
        Open
      </Button>
      <Button type="button" variant="outline" onClick={() => w.list.archiveRow(row)}>
        {row.archived ? "Restore" : "Archive"}
      </Button>
    </div>
  );
}
function TemplateListView({ w }: { w: PilotWorkspaceState }) {
  const { list, work } = w;
  const { next } = list;
  return (
    <fieldset disabled={work.busy} className="space-y-4">
      <TemplateCreateControls w={w} />
      <label className="block">
        <input type="checkbox" checked={list.archived} onChange={(e) => list.toggleArchived(e.target.checked)} />{" "}
        Archived templates
      </label>
      <Button type="button" variant="outline" onClick={() => void work.run(() => list.refresh())}>
        Refresh templates
      </Button>
      {next && (
        <Button type="button" variant="outline" onClick={() => void work.run(() => list.refresh(list.archived, next))}>
          Next templates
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
  const { api, editor, work } = w;
  const { versions, inspection } = editor;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" disabled={work.busy} onClick={w.leaveEditor}>
          Back to templates
        </Button>
        <h2 className="font-medium">{opened.template.name}</h2>
        <select
          aria-label="Template version"
          className="rounded border bg-background p-2"
          value={opened.version.id}
          disabled={work.busy}
          onChange={(e) => editor.changeVersion(opened.template.id, e.target.value)}
        >
          {versions.map((v) => (
            <option key={v.id} value={v.id}>
              Version {v.versionNo} · {v.state}
            </option>
          ))}
        </select>
      </div>
      {inspection !== null && (
        <details className="rounded border p-2">
          <summary>Private imported workbook inspection</summary>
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
  const w = usePilotWorkspace(companyId);
  const { catalog } = w;
  const { opened } = w.editor;
  const { busy, error } = w.work;
  return (
    <main className="w-full min-w-0 max-w-full space-y-4 p-4">
      <PageHeader title="Report Builder · restricted pilot" showBackButton={false}>
        <Link href="/" className="text-sm underline">
          Return to ERP
        </Link>
      </PageHeader>
      <p className="text-sm text-muted-foreground">
        Draft design and preview. Validated publication and manual output require the separate server opt-in. Automated
        delivery remains disabled pending audience and worker review.
      </p>
      {!catalog && (
        <Button type="button" disabled={busy} onClick={w.openWorkspace}>
          Open authorized workspace
        </Button>
      )}
      {catalog &&
        (!opened ? (
          <TemplateListView w={w} />
        ) : (
          <OpenedTemplateView w={w} opened={opened} catalog={catalog} actorId={actorId} companyId={companyId} />
        ))}
      {busy && <p role="status">Working…</p>}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
          <ErrorHelpButton />
        </p>
      )}
    </main>
  );
}
