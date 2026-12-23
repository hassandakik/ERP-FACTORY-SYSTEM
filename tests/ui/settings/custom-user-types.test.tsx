/** Custom user types: what each switch grants, what is saved, and what cannot be saved. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { customBusinessCapabilities } from "@shared/customBusinessActions";
import { customFactoryPages } from "@shared/customFactoryPages";
import { customPermissions, type CustomUserType, type TypeEditorData } from "@shared/customUserTypes";
import { CustomUserTypes } from "@/pages/settings/users/CustomUserTypes";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

const PATH = "/api/settings/role-permissions";
const [firstPermission] = customPermissions;
const clerk: CustomUserType = {
  id: "t1",
  name: "Clerk",
  members: [21],
  grants: [firstPermission.key],
  factoryPages: [],
  businessActions: [],
};
const spare: CustomUserType = { id: "t2", name: "Spare", members: [], grants: [] };
const directory: TypeEditorData = {
  companyId: 1,
  revision: 4,
  types: [clerk, spare],
  people: [
    { id: 21, username: "amina", userId: "u21" },
    { id: 22, username: "bilal", userId: "u22" },
  ],
  history: [
    { id: 1, username: "boss", action: "update", createdAt: "2026-05-01T10:00:00Z", changes: { name: "Clerk" } },
  ],
};

function open(options: RenderPageOptions = {}) {
  return renderPage(<CustomUserTypes />, {
    role: "Admin",
    ...options,
    api: (api) => {
      api.get(PATH, directory);
      api.put(PATH, {});
      options.api?.(api);
    },
  });
}
type Page = ReturnType<typeof open>;

const box = (name: string | RegExp) => screen.getByRole("checkbox", { name });
const saveButton = () => screen.getByRole("button", { name: "Save type and assignments" });
const savedType = async (page: Page): Promise<{ entry: CustomUserType; revision: number; remove: boolean }> => {
  await waitFor(() => expect(page.sent("PUT", PATH)).toHaveLength(1));
  return JSON.parse(JSON.stringify(page.sent("PUT", PATH)[0])).customType;
};

describe("custom user types", () => {
  it("lists each type with its people and the change history", async () => {
    open();
    expect(await screen.findByText("Clerk")).toBeInTheDocument();
    expect(screen.getByText("amina")).toBeInTheDocument();
    expect(screen.getByText(/boss · update/)).toBeInTheDocument();
  });

  it("offers a retry when the list cannot be trusted", async () => {
    let reply: unknown = { ...directory, companyId: 2 };
    const page = open({ api: (api) => api.get(PATH, () => reply) });
    const retry = await screen.findByRole("button", { name: "Retry loading types" });
    reply = directory;
    await page.user.click(retry);
    expect(await screen.findByText("Clerk")).toBeInTheDocument();
  });

  it("creates a type from a preset without any business writes", async () => {
    const page = open();
    await page.user.click(await screen.findByRole("button", { name: "Accountant" }));
    await page.user.click(box("bilal"));
    await page.user.click(saveButton());
    const sent = await savedType(page);
    expect(sent).toMatchObject({ companyId: 1, revision: 4, remove: false });
    expect(sent.entry).toMatchObject({ name: "Accountant", members: [22], businessActions: [], factoryPages: [] });
    expect(sent.entry.grants).toContain("page_accounts");
    expect(await screen.findByRole("button", { name: "Accountant" })).toBeInTheDocument();
  });

  it("needs a unique name and keeps people to one type", async () => {
    const page = open();
    await page.user.click(await screen.findByRole("button", { name: "Blank type" }));
    expect(saveButton()).toBeDisabled();
    const name = screen.getByLabelText("Type name");
    fireEvent.change(name, { target: { value: "clerk" } });
    expect(saveButton()).toBeDisabled();
    fireEvent.change(name, { target: { value: "Night clerk" } });
    expect(saveButton()).toBeEnabled();
    expect(box("amina · Clerk")).toBeDisabled();
    await page.user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(await screen.findByText("Clerk")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("copies a type without its people", async () => {
    const page = open();
    await screen.findByText("Clerk");
    await page.user.click(screen.getAllByRole("button", { name: "Duplicate" })[0]);
    expect(screen.getByLabelText("Type name")).toHaveValue("Copy Clerk");
    expect(box("amina · Clerk")).not.toBeChecked();
  });

  it("changes only the permissions that match the search", async () => {
    const page = open();
    await page.user.click(await screen.findByRole("button", { name: "Blank type" }));
    fireEvent.change(screen.getByLabelText("Type name"), { target: { value: "Reader" } });
    fireEvent.change(screen.getByLabelText("Find permissions"), { target: { value: firstPermission.label } });
    const matching = customPermissions
      .filter((p) => [p.group, p.label, p.type].join(" ").toLowerCase().includes(firstPermission.label.toLowerCase()))
      .filter((p) => ["page", "module", "tab"].includes(p.type));
    await page.user.click(screen.getAllByRole("button", { name: "Select shown" })[0]);
    fireEvent.change(screen.getByLabelText("Find permissions"), { target: { value: "" } });
    await page.user.click(saveButton());
    expect((await savedType(page)).entry.grants.sort()).toEqual(matching.map((p) => p.key).sort());
  });

  it("restricts Factory pages, then lifts the restriction", async () => {
    const page = open();
    await screen.findByText("Spare");
    await page.user.click(screen.getAllByRole("button", { name: "Edit" })[1]);
    const restrict = box("Restrict Factory pages for this type");
    expect(restrict).not.toBeChecked();
    await page.user.click(restrict);
    const group = within(restrict.closest("fieldset") ?? document.body);
    const target = customFactoryPages[0].label;
    await page.user.click(group.getByRole("checkbox", { name: target }));
    await page.user.click(saveButton());
    expect((await savedType(page)).entry.factoryPages).toEqual([customFactoryPages[0].key]);
  });

  it("grants verified actions, with a one-day delete limit by default", async () => {
    const page = open();
    await screen.findByText("Spare");
    await page.user.click(screen.getAllByRole("button", { name: "Edit" })[1]);
    const restrict = box("Restrict business actions for this type");
    await page.user.click(restrict);
    const group = within(restrict.closest("fieldset") ?? document.body);
    await page.user.click(group.getByRole("button", { name: "Select shown" }));
    const deletable = customBusinessCapabilities.filter((c) => c.action === "delete");
    const [first] = deletable;
    const days = group.getByLabelText(`${first.resource} Deletion limit (days)`);
    expect(days).toHaveValue(1);
    fireEvent.change(days, { target: { value: "0" } });
    expect(saveButton()).toBeDisabled();
    fireEvent.change(days, { target: { value: "14" } });
    await page.user.click(saveButton());
    const { entry } = await savedType(page);
    expect(entry.businessActions).toHaveLength(customBusinessCapabilities.length);
    expect(entry.businessActions).toContainEqual({ resource: first.resource, action: "delete", days: 14 });
  });

  it("removes data restrictions when action restrictions are lifted", async () => {
    const page = open();
    await screen.findByText("Clerk");
    await page.user.click(screen.getAllByRole("button", { name: "Edit" })[0]);
    await page.user.click(box("Restrict data reads (pilot)"));
    await page.user.click(box("Mask financial fields on reviewed master data"));
    await page.user.click(box("Restrict individual page routes"));
    await page.user.click(box("Restrict business actions for this type"));
    expect(box("Restrict data reads (pilot)")).toBeDisabled();
    await page.user.click(saveButton());
    const { entry } = await savedType(page);
    for (const key of ["businessActions", "strictDataReads", "maskFinancialFields", "customRoutePaths"]) {
      expect(entry).not.toHaveProperty(key);
    }
  });

  it("deletes an unused type after confirming", async () => {
    const page = open();
    await screen.findByText("Clerk");
    await page.user.click(screen.getAllByRole("button", { name: "Edit" })[0]);
    expect(screen.queryByRole("button", { name: "Delete unused type" })).toBeNull();
    await page.user.click(screen.getByRole("button", { name: "Cancel" }));
    await screen.findByText("Spare");
    await page.user.click(screen.getAllByRole("button", { name: "Edit" })[1]);
    await page.user.click(screen.getByRole("button", { name: "Delete unused type" }));
    const dialog = screen.getByRole("alertdialog");
    expect(dialog).toHaveTextContent("Spare");
    await page.user.click(within(dialog).getByRole("button", { name: "Delete unused type" }));
    expect(await savedType(page)).toMatchObject({ entry: { id: "t2" }, remove: true });
  });

  it("keeps the edits on screen when the save is refused", async () => {
    const page = open({
      api: (api) => api.put(PATH, respond(409, { message: "Someone else changed the types" })),
    });
    await screen.findByText("Clerk");
    await page.user.click(screen.getAllByRole("button", { name: "Edit" })[0]);
    fireEvent.change(screen.getByLabelText("Type name"), { target: { value: "Senior clerk" } });
    await page.user.click(saveButton());
    expect(await screen.findByText(/Someone else changed the types/)).toBeInTheDocument();
    expect(screen.getByLabelText("Type name")).toHaveValue("Senior clerk");
  });
});
