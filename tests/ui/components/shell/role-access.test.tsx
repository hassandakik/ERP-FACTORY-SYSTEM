/** What a role may see: the restrictions editor, and which factory links the menus offer. */
import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AdvancedRestrictionsPanel } from "@/components/AdvancedRestrictionsPanel";
import { isFactoryHubTabUrlVisible, isFactoryPageUrlVisible } from "@/components/factoryNavVisibility";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";

const PERMISSIONS = "/api/settings/role-permissions";
function renderRestrictions(role: string, saved: object[] = [], options: RenderPageOptions = {}) {
  return renderPage(<AdvancedRestrictionsPanel role={role} companyId={1} companyName="Harbour" />, {
    ...options,
    api: (api) => {
      api.get(PERMISSIONS, saved);
      api.put(PERMISSIONS, { ok: true });
      options.api?.(api);
    },
  });
}

describe("Advanced restrictions", () => {
  it("does not apply to administrators", () => {
    renderRestrictions("Admin");
    expect(screen.getByText(/accounts always have full access/)).toBeInTheDocument();
  });

  it("grants a normal user one permission: ticked means allowed", async () => {
    const page = renderRestrictions("Normal User", [
      { role: "Normal User", featureKey: "mod_erp", enabled: true },
      { role: "Accountant", featureKey: "mod_pos", enabled: true },
    ]);
    expect(await screen.findByText("1 granted")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("section-module"));
    expect(screen.getByRole("checkbox", { name: "ERP Module" })).toBeChecked();
    expect(screen.getByText("partial")).toBeInTheDocument();
    await page.user.click(screen.getByRole("checkbox", { name: "Factory Module" }));
    await waitFor(() =>
      expect(page.sent("PUT", PERMISSIONS)).toEqual([
        { companyId: 1, permissions: [{ role: "Normal User", featureKey: "mod_factory", enabled: true }] },
      ])
    );
    await page.user.click(screen.getByTestId("section-module"));
    expect(screen.queryByRole("checkbox", { name: "ERP Module" })).not.toBeInTheDocument();
  });

  it("restricts another role: ticked means hidden, one by one or a whole section", async () => {
    const page = renderRestrictions("Manager", [{ role: "Manager", featureKey: "mod_erp", enabled: false }]);
    expect(await screen.findByText("1 restricted")).toBeInTheDocument();
    expect(screen.getByText(/at Harbour/)).toBeInTheDocument();
    await page.user.type(screen.getByRole("searchbox", { name: "Search permissions" }), "ERP Module");
    await page.user.click(await screen.findByRole("checkbox", { name: "ERP Module" }));
    await waitFor(() =>
      expect(page.sent("PUT", PERMISSIONS)).toEqual([
        { companyId: 1, permissions: [{ role: "Manager", featureKey: "mod_erp", enabled: true }] },
      ])
    );
    await waitFor(() => expect(screen.getByTestId("button-check-all-module")).toBeEnabled());
    await page.user.click(screen.getByTestId("button-check-all-module"));
    await waitFor(() => expect(page.sent("PUT", PERMISSIONS)).toHaveLength(2));
    expect(page.sent("PUT", PERMISSIONS)[1]).toMatchObject({
      permissions: expect.arrayContaining([{ role: "Manager", featureKey: "mod_erp", enabled: false }]),
    });
    await page.user.type(screen.getByRole("searchbox", { name: "Search permissions" }), "zzz");
    expect(screen.getByText("No permissions match your search.")).toBeInTheDocument();
  });

  it("says when a change was not saved", async () => {
    const page = renderRestrictions("Manager", [], {
      api: (api) => api.put(PERMISSIONS, respond(409, { message: "Role is managed elsewhere" })),
    });
    await page.user.click(await screen.findByTestId("button-check-all-module"));
    expect(await screen.findByText(/Role is managed elsewhere/)).toBeInTheDocument();
  });
});

describe("Factory links a user is offered", () => {
  const full = { fullAccess: true, pageKeys: [], hiddenCostFields: [] };
  const none = { ...full, fullAccess: false };
  const page = (url: string, over: object = {}) =>
    isFactoryPageUrlVisible(url, { myAccess: full, settings: {}, role: "Company Owner", isAdmin: false, ...over });

  it("waits for the user's grants and hides unknown pages", () => {
    expect(page("/factory/accounts")).toBe(true);
    expect(page("/factory/accounts", { myAccess: undefined })).toBe(false);
    expect(page("/factory/no-such-page")).toBe(false);
    expect(page("/factory/accounts", { myAccess: none, role: "Accountant" })).toBe(false);
    expect(page("/factory/accounts", { myAccess: none, role: "Admin" })).toBe(true);
  });

  it("keeps the sale returns tab for administrators", () => {
    expect(page("/factory/invoicing?tab=sale-returns", { role: "Admin" })).toBe(false);
    expect(page("/factory/invoicing?tab=sale-returns", { role: "Admin", isAdmin: true })).toBe(true);
  });

  it("follows the company's tab switches and the user's hidden tabs", () => {
    const pending = "/factory/invoicing?tab=pending";
    const hidden = { ...full, hiddenCostFields: ["hide_invoicing_loadings_tab"] };
    expect(isFactoryHubTabUrlVisible(pending, undefined, {})).toBe(false);
    expect(isFactoryHubTabUrlVisible(pending, full, {})).toBe(true);
    expect(isFactoryHubTabUrlVisible(pending, hidden, {})).toBe(false);
    expect(isFactoryHubTabUrlVisible(pending, full, { loadingsTabPendingEnabled: false })).toBe(false);
    expect(isFactoryHubTabUrlVisible("/factory/invoicing?tab=orders", hidden, {})).toBe(true);
    const priority = "/factory/sales/loadings?tab=priority";
    expect(isFactoryHubTabUrlVisible(priority, full, { loadingsTabPendingEnabled: false })).toBe(false);
    expect(isFactoryHubTabUrlVisible(priority, full, undefined)).toBe(true);
    const barcode = "/factory/bales-hub?tab=barcode";
    expect(isFactoryHubTabUrlVisible(barcode, full, { balesTabBarcodeEnabled: false })).toBe(false);
    expect(isFactoryHubTabUrlVisible(barcode, full, {})).toBe(true);
  });
});
