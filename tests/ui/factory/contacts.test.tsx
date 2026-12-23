/** The Factory phone book: search, filters, adding, editing, copying and removing contacts. */
import { describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import FactoryContacts from "@/pages/factory/contacts/FactoryContacts";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

const contact = (id: number, name: string, extra: object = {}) => ({
  id,
  companyId: 1,
  name,
  role: null,
  numbers: [],
  notes: null,
  createdAt: "",
  updatedAt: "",
  ...extra,
});
const LIST = [
  contact(1, "Ali", { role: "Forklift driver", numbers: [{ label: "Mobile", number: "0244" }], notes: "Nights" }),
  contact(2, "Bea", { role: "Bank manager" }),
  contact(3, "Cho", { role: "Fire service", numbers: [{ label: "", number: "0555" }] }),
  contact(4, "Dan", { role: "Attorney" }),
  contact(5, "Eve", { role: "Strapping rolls" }),
  contact(6, "Fay", { role: "Cook" }),
];
const PATH = "/api/factory/contacts";
const open = (options: RenderPageOptions = {}, items: unknown = LIST) =>
  renderPage(<FactoryContacts />, {
    appMode: "factory",
    ...options,
    api: (api) => {
      api.get(PATH, { items, hasMore: false });
      options.api?.(api);
    },
  });
const names = () =>
  within(screen.getByTestId("factory-contacts-table"))
    .getAllByRole("row")
    .slice(1)
    .map((row) => within(row).getAllByRole("cell")[0].textContent);

describe("Factory contacts", () => {
  it("searches, filters and sorts", async () => {
    const page = open();
    await screen.findByText("Ali");
    await page.user.click(screen.getByRole("button", { name: /Sort by name/ }));
    expect(names()[0]).toBe("Fay");
    for (const [filter, found] of [
      ["With phone number", ["Cho", "Ali"]],
      ["With notes", ["Ali"]],
      ["Without phone number", ["Fay", "Eve", "Dan", "Bea"]],
      ["Without notes", ["Fay", "Eve", "Dan", "Cho", "Bea"]],
    ] as const) {
      await page.user.click(screen.getByRole("button", { name: /^Filters/ }));
      await page.user.click(await screen.findByRole("menuitemradio", { name: filter }));
      expect(names()).toEqual(found);
    }
    await page.user.type(screen.getByPlaceholderText("Search name, role, number…"), "0244");
    expect(await screen.findByText("No contacts match your search or filters.")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(names()).toHaveLength(6);
    const before = page.api.callsTo("GET", PATH).length;
    await page.user.click(screen.getByRole("button", { name: "Refresh contacts" }));
    await waitFor(() => expect(page.api.callsTo("GET", PATH).length).toBeGreaterThan(before));
  });

  it("adds a contact with the numbers that were filled in", async () => {
    let answer: object = respond(500, { message: "Try later" });
    const page = open({ api: (api) => api.post(PATH, () => answer) }, []);
    expect(await screen.findByText("No contacts yet. Add one to get started.")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-add-contact"));
    const dialog = within(await screen.findByRole("dialog", { name: "Add Contact" }));
    const save = dialog.getByRole("button", { name: "Add Contact" });
    await page.user.click(save);
    expect(await screen.findByText("Name is required")).toBeInTheDocument();
    await page.user.type(dialog.getByLabelText("Name *"), "Gus");
    await page.user.type(dialog.getByLabelText("Role / Purpose"), "Plumber");
    await page.user.type(dialog.getByLabelText("Phone 1 number"), "0200");
    await page.user.click(dialog.getByRole("button", { name: "Add" }));
    await page.user.click(dialog.getByRole("button", { name: "Add" }));
    await page.user.click(dialog.getByRole("button", { name: "Remove phone 3" }));
    await page.user.type(dialog.getByLabelText("Phone 2 label"), "Home");
    await page.user.type(dialog.getByLabelText("Notes"), "Weekends");
    await page.user.click(save);
    expect(await dialog.findByRole("alert")).toHaveTextContent("Contact could not be saved");
    answer = {};
    await page.user.click(save);
    expect(await screen.findByText("Contact added")).toBeInTheDocument();
    expect(page.sent("POST", PATH).at(-1)).toEqual({
      name: "Gus",
      role: "Plumber",
      numbers: [{ label: "Mobile", number: "0200" }],
      notes: "Weekends",
    });
  });

  it("edits, copies a number and removes a contact", async () => {
    let answer: object = respond(500, {});
    const page = open({ api: (api) => api.patch(`${PATH}/2`, {}).delete(`${PATH}/1`, () => answer) });
    await page.user.click(await screen.findByTestId("button-edit-contact-2"));
    const dialog = within(await screen.findByRole("dialog", { name: "Edit Contact" }));
    await page.user.type(dialog.getByLabelText("Name *"), "trice");
    await page.user.click(dialog.getByRole("button", { name: "Save Changes" }));
    expect(await screen.findByText("Contact updated")).toBeInTheDocument();
    expect(page.sent("PATCH", `${PATH}/2`)[0]).toMatchObject({ name: "Beatrice", numbers: [] });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    const copy = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    await page.user.click(screen.getAllByRole("button", { name: "Copy phone number" })[0]);
    expect(copy).toHaveBeenCalledWith("0244");
    expect(await screen.findByRole("button", { name: "Phone number copied" })).toBeInTheDocument();
    copy.mockRestore();

    await page.user.click(screen.getByTestId("button-delete-contact-1"));
    const confirm = within(await screen.findByRole("alertdialog"));
    await page.user.click(confirm.getByRole("button", { name: "Delete" }));
    expect(await screen.findByText("Delete failed")).toBeInTheDocument();
    answer = {};
    await page.user.click(confirm.getByRole("button", { name: "Delete" }));
    expect(await screen.findByText("Contact deleted")).toBeInTheDocument();
  });

  it("offers a retry instead of calling a list that failed to load empty", async () => {
    let answer: object = respond(500, {});
    const page = open({ role: "View Only", api: (api) => api.get(PATH, () => answer) });
    const retry = await screen.findByRole("button", { name: "Try again" }, { timeout: 5000 });
    expect(screen.queryByText(/No contacts yet/)).toBeNull();
    answer = { items: LIST, hasMore: false };
    await page.user.click(retry);
    expect(await screen.findByText("Ali")).toBeInTheDocument();
    expect(screen.queryByTestId("button-edit-contact-1")).toBeNull();
  });
});
