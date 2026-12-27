/** Users settings: editing a person must never lift restrictions nobody touched. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import type { SettingsUserRow } from "@/pages/settings/settingsTypes";
import { UsersSection } from "@/pages/settings/users/UsersSection";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

const USER = "/api/factory/users/u1";
const COSTS = "/api/erp-user-hidden-costs/u1";
const restricted: SettingsUserRow = {
  id: "u1",
  username: "amina",
  displayName: "Amina K",
  role: "Normal User",
  active: true,
  hasErpAccess: true,
  hasFactoryAccess: false,
  pageAccess: ["factory/stock-entry"],
  hiddenCostFields: ["inventory_avg_rate"],
};
const boss: SettingsUserRow = {
  ...restricted,
  id: "u2",
  username: "boss",
  displayName: null,
  role: "Admin",
  pageAccess: [],
};
// What /api/users returns: the login only.
const logins = [
  { id: "u1", username: "amina", active: true },
  { id: "u2", username: "boss", active: true },
  { id: "u3", username: "outsider", active: true },
];

function open(options: RenderPageOptions = {}, appMode = "erp") {
  let saved = restricted;
  return renderPage(<UsersSection appMode={appMode} />, {
    role: "Developer",
    ...options,
    api: (api) => {
      api.get("/api/users", logins);
      api.get("/api/factory/users", () => [boss, saved]);
      api.put(USER, ({ body }) => {
        saved = { ...saved, ...JSON.parse(JSON.stringify(body)) };
        return { message: "User access updated" };
      });
      api.delete(USER, {});
      api.post("/api/factory/users", {});
      api.get(/^\/api\/erp-user-hidden-costs\/u\d$/, { hiddenCostFields: ["sales_profit_cost"] });
      api.put(COSTS, {});
      api.get(/^\/api\/users\/u\d\/company-roles$/, []);
      api.get(/^\/api\/user-feature-overrides\/u\d$/, respond(404, { message: "none" }));
      api.post("/api/auth/confirm-password", {});
      options.api?.(api);
    },
  });
}
type Page = ReturnType<typeof open>;

async function openUser(page: Page, id = "u1") {
  await page.user.click(await screen.findByTestId(`row-user-${id}`));
  await screen.findByTestId("input-drawer-username");
}
const rename = (name: string) => fireEvent.change(screen.getByLabelText("Display Name"), { target: { value: name } });
async function confirmPassword(page: Page) {
  await page.user.type(await screen.findByLabelText("Your password"), "secret");
  await page.user.click(screen.getByTestId("button-submit-confirm-password"));
}
async function save(page: Page) {
  await page.user.click(await screen.findByTestId("button-save-all-changes"));
  await confirmPassword(page);
}

describe("the user list", () => {
  it("shows each person's access in this company, and who is not in it", async () => {
    open();
    expect(await screen.findByTestId("row-user-u1")).toHaveTextContent("Amina Kamina");
    expect(screen.getByTestId("row-user-u1")).toHaveTextContent("ERP only");
    expect(screen.getByTestId("row-user-u1")).toHaveTextContent(/Custom — Factory: 1\/\d+/);
    expect(screen.getByTestId("row-user-u2")).toHaveTextContent("ERP + Factory·Full access");
    expect(screen.getByTestId("row-user-u3")).toHaveTextContent("Not in this company");
  });

  it("does not let anyone be edited while their access could not be loaded", async () => {
    let up = false;
    const page = open({
      api: (api) => api.get("/api/factory/users", () => (up ? [restricted] : respond(500, { message: "down" }))),
    });
    const retry = await screen.findByRole("button", { name: "Try again" });
    expect(screen.queryByTestId("row-user-u1")).toBeNull();
    up = true;
    await page.user.click(retry);
    expect(await screen.findByTestId("row-user-u1")).toHaveTextContent("ERP only");
  });
});

describe.each(["erp", "factory"])("editing a person in %s", (appMode) => {
  it("keeps every restriction when only the name changes", async () => {
    const page = open({}, appMode);
    await openUser(page);
    rename("Amina Khoury");
    await save(page);
    await waitFor(() => expect(page.sent("PUT", COSTS)).toHaveLength(1));
    expect(page.sent("PUT", USER)).toEqual([
      {
        displayName: "Amina Khoury",
        hasErpAccess: true,
        hasFactoryAccess: false,
        pageAccess: ["factory/stock-entry"],
        hiddenCostFields: ["inventory_avg_rate"],
      },
    ]);
    expect(page.sent("PUT", COSTS)).toEqual([{ hiddenCostFields: ["sales_profit_cost"] }]);
    // The drawer now compares against the saved user, and the list shows the new name.
    await waitFor(() => expect(screen.queryByText("Unsaved changes")).toBeNull());
    expect(screen.getByTestId("row-user-u1")).toHaveTextContent("Amina Khoury");
  });
});

describe("the user drawer", () => {
  it("leaves ERP cost restrictions alone when they could not be loaded", async () => {
    const page = open({ api: (api) => api.get(COSTS, respond(500, { message: "down" })) });
    await openUser(page);
    // Only one message shows at a time. This one comes a moment after the failed
    // load, so a save made before it would have its own warning replaced.
    await screen.findByText("Some data could not be loaded");
    rename("Amina Khoury");
    await save(page);
    expect(await screen.findByText("ERP cost restrictions were not changed")).toBeInTheDocument();
    expect(page.sent("PUT", USER)).toHaveLength(1);
    expect(page.sent("PUT", COSTS)).toEqual([]);
  });

  it("saves new app access, credentials and says the password is included", async () => {
    const page = open();
    await openUser(page);
    await page.user.click(screen.getByRole("switch", { name: "Factory" }));
    fireEvent.change(screen.getByLabelText("Username"), { target: { value: "amina2" } });
    expect(screen.getByText("Will change on save")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-show-password-reset"));
    await page.user.type(screen.getByLabelText("New Password"), "fresh-pass");
    expect(screen.getByText("Unsaved changes · includes new password")).toBeInTheDocument();
    await save(page);
    await waitFor(() => expect(page.sent("PUT", USER)).toHaveLength(1));
    expect(page.sent("PUT", USER)[0]).toMatchObject({
      username: "amina2",
      password: "fresh-pass",
      hasFactoryAccess: true,
      pageAccess: ["factory/stock-entry"],
    });
  });

  it("puts everything back on Discard", async () => {
    const page = open();
    await openUser(page);
    rename("Someone else");
    await page.user.click(screen.getByRole("switch", { name: "ERP" }));
    await page.user.click(screen.getByTestId("button-discard-changes"));
    expect(screen.getByLabelText("Display Name")).toHaveValue("Amina K");
    expect(screen.getByRole("switch", { name: "ERP" })).toBeChecked();
    expect(screen.queryByText("Unsaved changes")).toBeNull();
    expect(page.writes()).toEqual([]);
  });

  it("keeps the edits when the save is refused", async () => {
    const page = open({ api: (api) => api.put(USER, respond(403, { message: "Cannot modify this account" })) });
    await openUser(page);
    rename("Amina Khoury");
    await save(page);
    expect(await screen.findByText("Update failed")).toBeInTheDocument();
    expect(screen.getByLabelText("Display Name")).toHaveValue("Amina Khoury");
    expect(page.sent("PUT", COSTS)).toEqual([]);
  });

  it("never sends restrictions for a privileged account", async () => {
    const page = open({ api: (api) => api.put("/api/factory/users/u2", {}) });
    await openUser(page, "u2");
    expect(screen.queryByTestId("switch-drawer-erp-access")).toBeNull();
    expect(screen.queryByTestId("button-delete-user")).toBeNull();
    rename("The Boss");
    await save(page);
    await waitFor(() => expect(page.sent("PUT", "/api/factory/users/u2")).toEqual([{ displayName: "The Boss" }]));
    expect(page.sent("PUT", "/api/erp-user-hidden-costs/u2")).toEqual([]);
  });

  it("removes a person after both confirmations", async () => {
    const page = open();
    await openUser(page);
    await page.user.click(screen.getByTestId("button-delete-user"));
    await page.user.click(screen.getByTestId("button-confirm-delete-user"));
    expect(page.writes()).toEqual([]);
    await confirmPassword(page);
    await waitFor(() => expect(page.api.callsTo("DELETE", USER)).toHaveLength(1));
    await waitFor(() => expect(screen.queryByTestId("input-drawer-username")).toBeNull());
  });
});

describe("adding a user", () => {
  it("creates the login after the password is confirmed and reloads the list", async () => {
    const page = open();
    await screen.findByTestId("row-user-u1");
    const before = page.api.callsTo("GET", "/api/users").length;
    await page.user.click(screen.getByTestId("button-add-user"));
    await page.user.type(screen.getByTestId("input-add-username"), "newbie");
    await page.user.type(screen.getByTestId("input-add-password"), "long-enough-1");
    await page.user.click(screen.getByRole("switch", { name: "Factory" }));
    await page.user.click(screen.getByTestId("button-create-user-submit"));
    await confirmPassword(page);
    expect(await screen.findByText("newbie has been added")).toBeInTheDocument();
    expect(page.sent("POST", "/api/factory/users")).toEqual([
      expect.objectContaining({ username: "newbie", hasErpAccess: true, hasFactoryAccess: false }),
    ]);
    await waitFor(() => expect(page.api.callsTo("GET", "/api/users").length).toBeGreaterThan(before));
  });

  it("shows why a user could not be created", async () => {
    const page = open({ api: (api) => api.post("/api/factory/users", respond(400, { message: "Username taken" })) });
    await page.user.click(await screen.findByTestId("button-add-user"));
    await page.user.type(screen.getByTestId("input-add-username"), "amina");
    await page.user.type(screen.getByTestId("input-add-password"), "long-enough-1");
    await page.user.click(screen.getByTestId("button-create-user-submit"));
    await confirmPassword(page);
    expect(await screen.findByText(/Username taken/)).toBeInTheDocument();
  });
});
