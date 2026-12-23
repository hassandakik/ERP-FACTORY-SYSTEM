/**
 * A small in-memory Report Builder server for page tests. Every command body is
 * parsed with the same shared schema the route uses, so a request the real
 * server would refuse as malformed is refused here too.
 */
import type { z } from "zod";
import { z as zod } from "zod";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import ReportBuilderPilotPage from "@/pages/ReportBuilderPilotPage";
import {
  archiveTemplateSchema,
  createTemplateSchema,
  readTemplateVersionSchema,
  saveTemplateDraftSchema,
  templateListSchema,
  versionListSchema,
} from "@shared/reportBuilder/templateCommands";
import {
  blankTemplateDefinition,
  type TemplateDefinition,
  type TemplateSection,
} from "@shared/reportBuilder/templateDefinition";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import type { FakeApi } from "../fakeApi";
import { catalog, definitionWith, STAMP, uuid } from "./reportFixtures";

const BASE = "/api/report-builder/";
type Answer = ReturnType<typeof respond> | object | null;
export const refused = (status = 409, code = "CONFLICT") =>
  respond(status, { code, message: "Report Builder request could not be completed." });

/** Registers one command endpoint that validates `{ input }` like the server does. */
export function command<T extends z.ZodType>(
  api: FakeApi,
  path: string,
  schema: T,
  handler: (input: z.output<T>) => Answer
) {
  api.post(BASE + path, ({ body }) => {
    const parsed = zod.strictObject({ input: schema }).safeParse(body);
    if (!parsed.success) return refused(400, "INVALID_REQUEST");
    return handler((parsed.data as { input: z.output<T> }).input);
  });
}

export interface StoredVersion {
  id: string;
  versionNo: number;
  state: string;
  definition: TemplateDefinition;
}
export interface StoredTemplate {
  id: string;
  name: string;
  archived: boolean;
  versions: StoredVersion[];
  sourceArtifactId?: string;
}
export function storedTemplate(n: number, definition: TemplateDefinition, changes: Partial<StoredTemplate> = {}) {
  const template: StoredTemplate = {
    id: uuid(n),
    name: "Monthly rent",
    archived: false,
    versions: [{ id: uuid(n * 100 + 1), versionNo: 1, state: "draft", definition }],
    ...changes,
  };
  return template;
}
const summary = (t: StoredTemplate) => ({
  companyId: 1,
  id: t.id,
  name: t.name,
  archived: t.archived,
  retentionDays: 365,
  updatedAt: STAMP,
});
const versionSummary = (t: StoredTemplate, v: StoredVersion) => ({
  companyId: 1,
  id: v.id,
  templateId: t.id,
  versionNo: v.versionNo,
  state: v.state,
  definitionVersion: 1,
  createdBy: "test-user",
  createdAt: STAMP,
  publishedAt: null,
});

/** Template endpoints over `templates`, which the handlers update in place. */
export function serveTemplates(api: FakeApi, templates: StoredTemplate[]) {
  const find = (id: string) => templates.find((t) => t.id === id);
  api.post(BASE + "catalog", catalog);
  command(api, "templates/list", templateListSchema, (input) => {
    const all = templates.filter((t) => t.archived === input.archived && (!input.after || t.id > input.after));
    const items = all.slice(0, input.limit);
    return { items: items.map(summary), next: all.length > input.limit ? items[items.length - 1].id : null };
  });
  command(api, "templates/create", createTemplateSchema, (input) => {
    const created = storedTemplate(50 + templates.length, blankTemplateDefinition(), { name: input.name });
    templates.push(created);
    return { template: summary(created), version: versionSummary(created, created.versions[0]) };
  });
  command(api, "templates/versions", versionListSchema, (input) => {
    const template = find(input.templateId);
    if (!template) return refused(404, "NOT_FOUND");
    const items = [...template.versions].sort((a, b) => b.versionNo - a.versionNo);
    return { template: summary(template), items: items.map((v) => versionSummary(template, v)), next: null };
  });
  command(api, "templates/read", readTemplateVersionSchema, (input) => {
    const template = find(input.templateId);
    const version = template?.versions.find((v) => v.id === input.versionId);
    if (!template || !version) return refused(404, "NOT_FOUND");
    return {
      template: summary(template),
      version: versionSummary(template, version),
      definition: version.definition,
      sourceArtifactId: template.sourceArtifactId ?? null,
      readinessIssues: [],
    };
  });
  command(api, "templates/archive", archiveTemplateSchema, (input) => {
    const template = find(input.templateId);
    if (!template || input.expectedUpdatedAt !== STAMP) return refused();
    template.archived = input.archived;
    return summary(template);
  });
  command(api, "templates/save", saveTemplateDraftSchema, (input) => {
    const template = find(input.templateId);
    const latest = template?.versions[template.versions.length - 1];
    if (!template || latest?.id !== input.expectedLatestVersionId) return refused();
    const versionNo = latest.versionNo + 1;
    const saved = { id: latest.id.slice(0, -2) + String(versionNo).padStart(2, "0"), versionNo, state: "draft" };
    template.versions.push({ ...saved, definition: input.definition });
    return versionSummary(template, template.versions[template.versions.length - 1]);
  });
}

export function openPilot(templates: StoredTemplate[], options: RenderPageOptions = {}) {
  return renderPage(<ReportBuilderPilotPage actorId="test-user" />, {
    confirmHost: true,
    ...options,
    api: (api) => {
      serveTemplates(api, templates);
      options.api?.(api);
    },
  });
}
export type PilotPage = ReturnType<typeof openPilot>;

export const click = async (page: PilotPage, name: string | RegExp, scope: HTMLElement = document.body) =>
  page.user.click(await within(scope).findByRole("button", { name }));

/** Opens the workspace and the only template in it, as a user does. */
export async function openEditor(template: StoredTemplate, options: RenderPageOptions = {}) {
  const page = openPilot([template], options);
  await click(page, "Open authorized workspace");
  await click(page, "Open");
  await screen.findByRole("region", { name: "Report layout editor" });
  await settled();
  return page;
}
export const settled = () => waitFor(() => expect(screen.queryByText("Working…")).not.toBeInTheDocument());
export const group = (name: string | RegExp) => screen.getByRole("group", { name });
export const region = (name: string) => screen.getByRole("region", { name });
export const lastSent = (page: PilotPage, path: string) => page.sent("POST", BASE + path).at(-1);
export const sentCount = (page: PilotPage, path: string) => page.sent("POST", BASE + path).length;

/** Saves the draft and returns the definition the server stored. */
export async function saveDraft(page: PilotPage, template: StoredTemplate) {
  await click(page, "Save draft");
  await screen.findByText("New draft version saved.");
  return template.versions[template.versions.length - 1].definition;
}
/** Opens a collapsed section by its heading. */
export async function expand(page: PilotPage, heading: string, scope: HTMLElement = document.body) {
  const summary = within(scope).getByText(heading, { selector: "summary" });
  if (!summary.closest("details")?.open) await page.user.click(summary);
}

export const set = (scope: HTMLElement, label: string | RegExp, value: string) =>
  fireEvent.change(within(scope).getByLabelText(label), { target: { value } });
export const options = (scope: HTMLElement, label: string) =>
  within(within(scope).getByLabelText(label))
    .getAllByRole("option")
    .map((o) => o.textContent);
/** The row holding `text`, to reach the buttons beside it. */
export function rowOf(scope: HTMLElement, text: string): HTMLElement {
  const row = within(scope).getByText(text, { selector: "span" }).parentElement;
  if (!row) throw new Error("No row around " + text);
  return row;
}
/** Opens a template holding one section, with that section selected. */
export async function openSection(section: { key: string }, cell: string, catalogChanges: object = {}) {
  const template = storedTemplate(1, definitionWith([section]));
  const page = await openEditor(template, {
    api: (api) => api.post(BASE + "catalog", { ...catalog, ...catalogChanges }),
  });
  await page.user.click(screen.getByRole("button", { name: cell }));
  return { template, page };
}
export async function savedSection(page: PilotPage, template: StoredTemplate, key: string): Promise<TemplateSection> {
  const saved = await saveDraft(page, template);
  const found = saved.worksheets[0].sections.find((s) => s.key === key);
  if (!found) throw new Error("Section was not saved");
  return found;
}
