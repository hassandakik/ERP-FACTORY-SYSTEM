/** Company roles card and role editor: what a role grants, what is sent, and which locations stay assigned. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { REPORT_BUILDER_USE_PERMISSION } from "@shared/reportBuilder/pilotRoles";
import type { UserCompanyRole } from "@shared/schema";
import { UserRolesCard } from "@/pages/settings/users/UserRolesCard";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

const base: UserCompanyRole = {
  id: 11,
  userId: "u1",
  companyId: 1,
  role: "Manager",
  assignedLocationId: null,
  posStation: null,
  daybookEditDays: 0,
  cashAccountId: null,
  canSellNegativeStock: false,
  posViewOnly: false,
  canAccessCustomers: false,
  canDeleteRecords: false,
  createdAt: new Date("2026-01-01"),
};
const cashier: UserCompanyRole = {
  ...base,
  id: 12,
  role: "POS",
  assignedLocationId: 5,
  posStation: 2,
  daybookEditDays: 1,
};

const locations = [
  { id: 4, name: "Depot", code: "DEP", companyId: 1 },
  { id: 5, name: "Main Shop", code: "MAIN", companyId: 1 },
  { id: 6, name: "Market", code: "MKT", companyId: 1 },
];
const ROLES = "/api/user-company-roles";
const LOCS = "/api/user-locations/u1/1";
const PERMS = "/api/admin/users/u1/security-permissions";
const CASH = "/api/user-location-cash-accounts/u1/1";

function open(roles: UserCompanyRole[], options: RenderPageOptions = {}) {
  return renderPage(<UserRolesCard userId="u1" companies={companies()} />, {
    role: "Admin",
    ...options,
    api: (api) => {
      api.get("/api/users/u1/company-roles", roles);
      api.get("/api/locations", locations);
      api.get("/api/ledger-accounts", [
        { id: 70, name: "Main Till", accountType: "Cash" },
        { id: 71, name: "Market Till", accountType: "Cash" },
        { id: 72, name: "Bank", accountType: "Bank" },
      ]);
      api.get("/api/permissions-v2/catalog", {});
      api.get("/api/settings/role-permissions", []);
      api.get(PERMS, { userId: "u1", companyId: 1, permissions: ["other.permission"] });
      // Deliberately not primary-first: the server gives no order.
      api.get(LOCS, [{ locationId: 4 }, { locationId: 5 }]);
      api.get(CASH, [
        { locationId: 4, cashAccountId: 71 },
        { locationId: 5, cashAccountId: 70 },
      ]);
      api.post(ROLES, {});
      api.patch(/^\/api\/user-company-roles\/\d+$/, {});
      api.delete(/^\/api\/user-company-roles\/\d+$/, {});
      api.put(LOCS, []);
      api.put(CASH, {});
      api.post("/api/auth/confirm-password", {});
      options.api?.(api);
    },
  });
}

function companies() {
  const common = { baseCurrency: "USD", isActive: true };
  return JSON.parse(
    JSON.stringify([
      { id: 1, name: "North Trading", ...common },
      { id: 2, name: "South Trading", ...common },
      { id: 13, name: "HASSAN TRADING", ...common },
      { id: 17, name: "JNAH", ...common },
    ])
  );
}

type Page = ReturnType<typeof open>;
async function choose(page: Page, label: string, option: string) {
  await page.user.click(screen.getByRole("combobox", { name: label }));
  await page.user.click(await screen.findByRole("option", { name: option }));
}
const save = (page: Page) => page.user.click(screen.getByTestId("button-save-role"));
const locationBox = (id: number) => within(screen.getByTestId(`checkbox-location-${id}`)).getByRole("checkbox");

describe("adding a role", () => {
  it("offers only the exact temporary Developer self-assignment and uses the existing role API", async () => {
    const page = open([], { role: "Developer", user: { id: "u1" }, company: { id: 13 } });
    await page.user.click(await screen.findByTestId("button-add-role-u1"));
    await choose(page, "Role", "Developer");
    await choose(page, "Company", "South Trading");
    expect(screen.getByTestId("button-save-role")).toBeDisabled();
    await choose(page, "Company", "JNAH");
    await choose(page, "Role", "Developer");
    await save(page);
    await waitFor(() => expect(page.sent("POST", ROLES)).toHaveLength(1));
    expect(page.sent("POST", ROLES)[0]).toMatchObject({ userId: "u1", companyId: 17, role: "Developer" });
  });

  it.each(["Admin", "Owner"] as const)("never offers Developer to a %s actor", async (role) => {
    const page = open([], { role, user: { id: "u1" }, company: { id: 13 } });
    await page.user.click(await screen.findByTestId("button-add-role-u1"));
    await page.user.click(screen.getByRole("combobox", { name: "Role" }));
    expect(screen.queryByRole("option", { name: "Developer" })).toBeNull();
  });

  it("never offers Developer to another user's editor", async () => {
    const page = open([], { role: "Developer", user: { id: "different-user" }, company: { id: 17 } });
    await page.user.click(await screen.findByTestId("button-add-role-u1"));
    await page.user.click(screen.getByRole("combobox", { name: "Role" }));
    expect(screen.queryByRole("option", { name: "Developer" })).toBeNull();
  });

  it("adds a manager with a preset and asks for the password before allowing deletions", async () => {
    const page = open([]);
    expect(await screen.findByText("No company roles assigned yet.")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-add-role-u1"));
    await page.user.click(screen.getByRole("button", { name: "Power" }));
    const preview = screen.getByTestId("permission-summary-card");
    expect(preview).toHaveTextContent("Delete and void records");
    expect(preview).toHaveTextContent("Back-date entries up to 30 days");
    expect(preview).toHaveTextContent("Selling below zero can cause inventory and cost discrepancies.");

    await save(page);
    expect(await screen.findByText("Enable delete / void permissions")).toBeInTheDocument();
    expect(page.sent("POST", ROLES)).toEqual([]);
    await page.user.type(screen.getByLabelText("Your password"), "secret");
    await page.user.click(screen.getByTestId("button-submit-confirm-password"));
    expect(await screen.findByText("Role assigned")).toBeInTheDocument();
    expect(page.sent("POST", ROLES)).toEqual([
      expect.objectContaining({
        userId: "u1",
        companyId: 1,
        role: "Manager",
        daybookEditDays: 30,
        canSellNegativeStock: true,
        canDeleteRecords: true,
        posViewOnly: false,
      }),
    ]);
    await waitFor(() => expect(screen.queryByTestId("inline-role-editor")).toBeNull());
  });

  it("does not grant Admin when the password is wrong or the prompt is cancelled", async () => {
    const page = open([], {
      api: (api) => api.post("/api/auth/confirm-password", respond(401, { message: "Incorrect password" })),
    });
    await page.user.click(await screen.findByTestId("button-add-role-u1"));
    await choose(page, "Role", "Admin");
    await save(page);
    expect(await screen.findByText("Grant Admin access")).toBeInTheDocument();
    await page.user.type(screen.getByLabelText("Your password"), "wrong");
    await page.user.click(screen.getByTestId("button-submit-confirm-password"));
    expect(await screen.findByText(/Incorrect password/)).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-cancel-confirm-password"));
    await waitFor(() => expect(screen.queryByText("Grant Admin access")).toBeNull());
    expect(page.sent("POST", ROLES)).toEqual([]);
  });

  it("clears the editing powers when switching to View Only", async () => {
    const page = open([]);
    await page.user.click(await screen.findByTestId("button-add-role-u1"));
    await page.user.click(screen.getByRole("button", { name: "Power" }));
    await choose(page, "Role", "View Only (ERP + Factory)");
    expect(screen.getByTestId("view-only-erp-factory-description")).toBeInTheDocument();
    expect(screen.queryByLabelText("Daybook Edit Days")).toBeNull();
    await save(page);
    await waitFor(() => expect(page.sent("POST", ROLES)).toHaveLength(1));
    expect(page.sent("POST", ROLES)[0]).toMatchObject({
      role: "View Only",
      daybookEditDays: 0,
      canSellNegativeStock: false,
      canDeleteRecords: false,
    });
  });

  it("offers Create Only only when the server allows assigning it", async () => {
    const page = open([], { api: (api) => api.get("/api/permissions-v2/catalog", { createOnlyAssignable: true }) });
    await page.user.click(await screen.findByTestId("button-add-role-u1"));
    fireEvent.change(screen.getByLabelText("Daybook Edit Days"), { target: { value: "9" } });
    await waitFor(() => expect(page.api.callsTo("GET", "/api/permissions-v2/catalog")).not.toHaveLength(0));
    await choose(page, "Role", "Create Only");
    expect(screen.getByTestId("create-only-role-description")).toBeInTheDocument();
    expect(screen.getByTestId("permission-summary-card")).toHaveTextContent("Add approved new records only");
    await save(page);
    await waitFor(() => expect(page.sent("POST", ROLES)).toHaveLength(1));
    expect(page.sent("POST", ROLES)[0]).toMatchObject({ role: "Create Only", daybookEditDays: 0 });
  });

  it("blocks assigning a role in another company unless the user is a Developer", async () => {
    const page = open([]);
    await page.user.click(await screen.findByTestId("button-add-role-u1"));
    await choose(page, "Company", "South Trading");
    expect(screen.getByRole("alert")).toHaveTextContent("Switch to this company before assigning its role.");
    expect(screen.getByTestId("button-save-role")).toBeDisabled();
  });

  it("shows why a save was refused and keeps the editor open", async () => {
    const page = open([], { api: (api) => api.post(ROLES, respond(400, { message: "Role already exists" })) });
    await page.user.click(await screen.findByTestId("button-add-role-u1"));
    await choose(page, "Role", "ERP Tester");
    expect(screen.getByText(/ERP Tester can be assigned to any company/)).toBeInTheDocument();
    await save(page);
    expect(await screen.findByText("Save failed")).toBeInTheDocument();
    expect(screen.getByText(/Role already exists/)).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-cancel-role"));
    expect(screen.queryByTestId("inline-role-editor")).toBeNull();
  });
});

describe("a cashier's locations", () => {
  async function edit(options: RenderPageOptions = {}) {
    const page = open([cashier], options);
    await page.user.click(await screen.findByTestId("button-edit-role-12"));
    return page;
  }

  it("keeps the primary location when saving, whatever order the server lists them in", async () => {
    const page = await edit();
    expect(await screen.findByText("2 selected")).toBeInTheDocument();
    expect(await screen.findByText("Main Till")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("POS Station"), { target: { value: "3" } });
    await page.user.click(screen.getByRole("switch", { name: "Allow 0-stock sales" }));
    await save(page);
    expect(await screen.findByText("Role updated")).toBeInTheDocument();
    expect(page.sent("PATCH", `${ROLES}/12`)).toEqual([
      expect.objectContaining({ assignedLocationId: 5, posStation: 3, canSellNegativeStock: true }),
    ]);
    expect(page.sent("PUT", LOCS)).toEqual([{ locationIds: [5, 4] }]);
    expect(page.sent("PUT", CASH)).toEqual([
      {
        mappings: [
          { locationId: 5, cashAccountId: 70 },
          { locationId: 4, cashAccountId: 71 },
        ],
      },
    ]);
  });

  it("shows the new locations in the list after saving", async () => {
    let assigned = [{ locationId: 4 }, { locationId: 5 }];
    const page = await edit({
      api: (api) => {
        api.get(LOCS, () => assigned);
        api.put(LOCS, () => (assigned = [{ locationId: 5 }]));
      },
    });
    const row = screen.getByTestId("role-item-12");
    expect(await within(row).findByText("2 locations")).toBeInTheDocument();
    await screen.findByText("2 selected");
    await page.user.click(locationBox(4));
    await save(page);
    expect(await within(screen.getByTestId("role-item-12")).findByText("Main Shop")).toBeInTheDocument();
  });

  it("does not offer to save a partial list when the locations could not be loaded", async () => {
    const page = await edit({ api: (api) => api.get(LOCS, respond(500, { message: "down" })) });
    expect(await screen.findByText("Could not load this user's locations")).toBeInTheDocument();
    expect(screen.getByText("At least one location required for POS roles.")).toBeInTheDocument();
    expect(screen.getByTestId("button-save-role")).toBeDisabled();
    expect(page.writes()).toEqual([]);
  });

  it("falls back to the role's own location when none are listed", async () => {
    await edit({ api: (api) => api.get(LOCS, []) });
    expect(await screen.findByText("1 selected")).toBeInTheDocument();
    expect(locationBox(5)).toBeChecked();
  });

  it("needs a cash account for every location, or only the primary with stock view", async () => {
    const page = await edit({ api: (api) => api.get(CASH, [{ locationId: 5, cashAccountId: 70 }]) });
    await screen.findByText("2 selected");
    await save(page);
    expect(await screen.findByText("Cash account required for: Depot")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);

    await page.user.click(screen.getByRole("switch", { name: "Multi-Location Stock View" }));
    await save(page);
    await waitFor(() => expect(page.sent("PUT", CASH)).toEqual([{ mappings: [{ locationId: 5, cashAccountId: 70 }] }]));
    expect(page.sent("PATCH", `${ROLES}/12`)).toEqual([expect.objectContaining({ posViewOnly: true })]);
  });

  it("selects all, clears, and picks a cash account from cash accounts only", async () => {
    const page = await edit();
    await screen.findByText("2 selected");
    await page.user.click(screen.getByRole("button", { name: "All" }));
    expect(screen.getByText("3 selected")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByTestId("button-save-role")).toBeDisabled();
    await page.user.click(locationBox(6));
    await page.user.click(screen.getByTestId("select-cash-account-loc-6"));
    expect(screen.queryByText("Bank")).toBeNull();
    await page.user.click(await screen.findByText("Market Till"));
    await page.user.click(screen.getByTestId("switch-pos-can-access-customers"));
    await save(page);
    await waitFor(() => expect(page.sent("PUT", LOCS)).toEqual([{ locationIds: [6] }]));
    expect(page.sent("PATCH", `${ROLES}/12`)).toEqual([
      expect.objectContaining({ assignedLocationId: 6, canAccessCustomers: true }),
    ]);
  });
});

describe("the role list", () => {
  it("summarises each role and removes one after confirming", async () => {
    const owner = { ...base, id: 13, companyId: 2, role: "Owner", daybookEditDays: 7, canSellNegativeStock: true };
    const page = open([base, owner]);
    const row = await screen.findByTestId("role-item-13");
    expect(row).toHaveTextContent("South Trading");
    expect(row).toHaveTextContent("7d edit window");
    expect(row).toHaveTextContent("Can sell 0-stock");
    await page.user.click(screen.getByTestId("button-delete-role-13"));
    expect(screen.getByRole("alertdialog")).toHaveTextContent("Remove the Owner role from South Trading?");
    await page.user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(page.writes()).toEqual([]);
    await page.user.click(screen.getByTestId("button-delete-role-13"));
    await page.user.click(screen.getByTestId("button-confirm-delete-role"));
    expect(await screen.findByText("Role removed")).toBeInTheDocument();
    expect(page.api.callsTo("DELETE", `${ROLES}/13`)).toHaveLength(1);
  });

  it("says so when a role cannot be removed", async () => {
    const page = open([base], {
      api: (api) => api.delete(`${ROLES}/11`, respond(409, { message: "Last admin" })),
    });
    await page.user.click(await screen.findByTestId("button-delete-role-11"));
    await page.user.click(screen.getByTestId("button-confirm-delete-role"));
    expect(await screen.findByText("Delete failed")).toBeInTheDocument();
  });

  it.each([
    { role: cashier, testId: "switch-pos-inventory-cost-u1-1", permission: "inventory.cost.view" },
    {
      role: { ...base, role: "Admin" },
      testId: "switch-report-builder-access-u1-1",
      permission: REPORT_BUILDER_USE_PERMISSION,
    },
  ])("turns $permission on and off without touching other permissions", async ({ role, testId, permission }) => {
    const page = open([role], {
      api: (api) => api.put(PERMS, ({ body }) => ({ userId: "u1", companyId: 1, ...JSON.parse(JSON.stringify(body)) })),
    });
    const toggle = await screen.findByTestId(testId);
    await waitFor(() => expect(toggle).toBeEnabled());
    expect(toggle).not.toBeChecked();
    await page.user.click(toggle);
    await waitFor(() => expect(toggle).toBeChecked());
    await page.user.click(toggle);
    await waitFor(() => expect(toggle).not.toBeChecked());
    expect(page.sent("PUT", PERMS)).toEqual([
      { permissions: [permission, "other.permission"].sort() },
      { permissions: ["other.permission"] },
    ]);
  });

  it("refuses to change access that belongs to another company", async () => {
    const page = open([cashier], {
      api: (api) => api.get(PERMS, { userId: "u1", companyId: 2, permissions: [] }),
    });
    const toggle = await screen.findByTestId("switch-pos-inventory-cost-u1-1");
    await waitFor(() => expect(toggle).toBeEnabled());
    await page.user.click(toggle);
    expect(await screen.findAllByRole("status")).not.toHaveLength(0);
    expect(toggle).not.toBeChecked();
    expect(page.writes()).toEqual([]);
  });
});
