import { useRef, useState } from "react";
import {
  createReportBuilderApi,
  type TemplateSummary,
  type VersionSummary,
  type OpenTemplate,
} from "./reportBuilderApi";
import type { MappingCatalog } from "./mappingModel";
import { confirmAction } from "@/components/ConfirmHost";
import { usePanelWork, type PanelWork } from "./reportPanelWork";
import { reportBuilderText, reportBuilderCatalog } from "@/i18n/catalog/report-builder";
import { useModuleTranslation } from "@/i18n/moduleCatalog";

export type PilotApi = ReturnType<typeof createReportBuilderApi>;
export type PilotCatalog = MappingCatalog & { validatedOutputEnabled?: boolean };

function useTemplateList(api: PilotApi, work: PanelWork) {
  const [rows, setRows] = useState<TemplateSummary[]>([]),
    [archived, setArchived] = useState(false),
    [next, setNext] = useState<string | null>(null);
  async function refresh(showArchived = archived, after?: string) {
    const page = await api.list(showArchived, after);
    if (work.alive.current) {
      setRows(page.items);
      setNext(page.next);
    }
  }
  function toggleArchived(value: boolean) {
    setArchived(value);
    void work.run(() => refresh(value));
  }
  function archiveRow(row: TemplateSummary) {
    void confirmAction(
      row.archived
        ? { title: reportBuilderText("report-builder.restoreThisTemplate") }
        : {
            title: reportBuilderText("report-builder.archiveThisTemplate"),
            description: reportBuilderText("report-builder.itsSchedulesAreDisabled"),
            tone: "destructive",
          }
    ).then((ok) => {
      if (ok)
        void work.run(async () => {
          await api.archive(row);
          await refresh();
        });
    });
  }
  return { rows, archived, next, refresh, toggleArchived, archiveRow };
}

function useOpenedTemplate(api: PilotApi, work: PanelWork) {
  const [opened, setOpened] = useState<OpenTemplate | null>(null),
    [versions, setVersions] = useState<VersionSummary[]>([]),
    [inspection, setInspection] = useState<unknown>(null);
  // The version the editor started from: saving moves `opened` on without restarting the editor.
  const [start, setStart] = useState({ versionId: "", session: 0 });
  // Raised when another version is opened or the editor closes, so a late save answer cannot replace what is shown.
  const generation = useRef(0);
  async function open(templateId: string, versionId?: string) {
    const page = await api.versions(templateId);
    const chosen = versionId ?? page.items[0]?.id;
    if (!chosen) throw Error(reportBuilderText("report-builder.versionUnavailable"));
    const value = await api.read(templateId, chosen);
    if (value.template.id !== templateId || value.version.id !== chosen)
      throw Error(reportBuilderText("report-builder.versionMismatch"));
    if (work.alive.current) {
      generation.current += 1;
      setVersions(page.items);
      setOpened(value);
      setStart(({ session }) => ({
        versionId: chosen,
        session: opened?.version.id === chosen ? session : session + 1,
      }));
    }
  }
  async function saveDraft(command: Parameters<PilotApi["save"]>[0]) {
    const from = generation.current;
    const saved = await api.save(command);
    if (!work.alive.current) return saved;
    // The template may be showing another version by now, or be closed: its version list still gains the draft.
    setVersions((list) =>
      list[0]?.templateId !== saved.templateId || list.some((v) => v.id === saved.id) ? list : [saved, ...list]
    );
    if (from === generation.current) setOpened((current) => current && { ...current, version: saved });
    return saved;
  }
  function changeVersion(templateId: string, id: string) {
    void confirmAction({
      title: reportBuilderText("report-builder.changeVersion"),
      description: reportBuilderText("report-builder.uncommittedEditsAreDiscarded"),
    }).then((ok) => {
      if (ok) void work.run(() => open(templateId, id));
    });
  }
  function close() {
    generation.current += 1;
    setOpened(null);
    setInspection(null);
  }
  return { opened, close, start, versions, inspection, setInspection, open, saveDraft, changeVersion };
}

export function usePilotWorkspace(companyId: number) {
  const { t } = useModuleTranslation(reportBuilderCatalog);
  const [api] = useState(() => createReportBuilderApi(companyId));
  const [catalog, setCatalog] = useState<PilotCatalog | null>(null);
  const [name, setName] = useState(""),
    [file, setFile] = useState<File | null>(null);
  const work = usePanelWork(false, t("report-builder.reportBuilderRequestFailed"));
  const list = useTemplateList(api, work);
  const editor = useOpenedTemplate(api, work);
  const openWorkspace = () =>
    void work.run(async () => {
      const result = await api.catalog();
      if (work.alive.current) setCatalog(result);
      await list.refresh();
    });
  const createBlank = () =>
    void work.run(async () => {
      const r = await api.create(name.trim());
      if (work.alive.current) {
        setName("");
        editor.setInspection(null);
      }
      await editor.open(r.template.id, r.version.id);
    });
  const importTemplate = () =>
    void work.run(async () => {
      if (!file) return;
      const r = await api.importWorkbook(name.trim(), file);
      if (work.alive.current) {
        setFile(null);
        setName("");
        editor.setInspection(r.inspection);
      }
      await editor.open(r.template.id, r.version.id);
    });
  function leaveEditor() {
    // The editor has local uncommitted changes. Require explicit confirmation
    // before discarding even if no changes were made.
    void confirmAction({
      title: reportBuilderText("report-builder.closeThisEditor"),
      description: reportBuilderText("report-builder.unsavedChangesWillBe"),
    }).then((ok) => {
      if (ok) {
        editor.close();
        void work.run(() => list.refresh());
      }
    });
  }
  return {
    api,
    catalog,
    name,
    setName,
    file,
    setFile,
    work,
    list,
    editor,
    openWorkspace,
    createBlank,
    importTemplate,
    leaveEditor,
  };
}
export type PilotWorkspaceState = ReturnType<typeof usePilotWorkspace>;
