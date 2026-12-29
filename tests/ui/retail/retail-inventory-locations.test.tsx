import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { respond } from "../fakeApi";
import { MAIN, MALL, openInventory } from "./retail-inventory-fixtures";

describe("Retail inventory location management", () => {
  it("creates a location and lists it", async () => {
    let locations = [MAIN];
    const page = openInventory({
      api: (api) => {
        api.get("/api/locations", () => locations);
        api.post("/api/locations", () => {
          locations = [MAIN, MALL];
          return MALL;
        });
      },
    });
    await page.user.click(await screen.findByLabelText("Inventory by location"));
    await page.user.click(await screen.findByTestId("button-create-retail-location"));
    await page.user.type(await screen.findByTestId("input-create-location-name"), "City Mall");
    await page.user.click(screen.getByTestId("button-confirm-create-location"));
    expect(await screen.findByRole("button", { name: /^City Mall/ })).toBeTruthy();
    expect(page.sent("POST", "/api/locations")).toEqual([{ name: "City Mall" }]);
  });

  it("renames a location by ID and updates the location filter", async () => {
    let locations = [MAIN, MALL];
    const page = openInventory({
      api: (api) => {
        api.get("/api/locations", () => locations);
        api.patch("/api/locations/2", ({ body }) => {
          locations = [MAIN, { ...MALL, name: (body as { name: string }).name }];
          return locations[1];
        });
      },
    });
    await page.user.click(await screen.findByLabelText("Inventory by location"));
    await page.user.click(await screen.findByTestId("manage-retail-location-2"));
    const dialog = within(screen.getByRole("dialog"));
    await page.user.clear(dialog.getByLabelText("Location name"));
    await page.user.type(dialog.getByLabelText("Location name"), "New Mall");
    await page.user.click(dialog.getByRole("button", { name: "Save name" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(page.sent("PATCH", "/api/locations/2")).toEqual([{ name: "New Mall" }]);
    expect(await screen.findByRole("button", { name: /^New Mall/ })).toBeTruthy();
  });

  it("requires explicit confirmation, then resets the filter when an empty location is deleted", async () => {
    let locations = [MAIN, MALL];
    const page = openInventory({
      api: (api) => {
        api.get("/api/locations", () => locations);
        api.delete("/api/locations/2", () => {
          locations = [MAIN];
          return { success: true, id: 2, name: MALL.name };
        });
      },
    });
    await page.user.click(await screen.findByRole("button", { name: /^City Mall/ }));
    await page.user.click(await screen.findByLabelText("Inventory by location"));
    await page.user.click(screen.getByTestId("manage-retail-location-2"));
    const dialog = within(screen.getByRole("dialog"));
    await page.user.click(dialog.getByRole("button", { name: "Delete location" }));
    const confirm = dialog.getByRole("button", { name: "Delete location" }) as HTMLButtonElement;
    expect(dialog.queryByLabelText("Type DELETE to confirm")).toBeNull();
    expect(page.api.callsTo("DELETE", "/api/locations/2")).toHaveLength(0);
    await page.user.click(confirm);
    await waitFor(() => expect(screen.queryByTestId("manage-retail-location-2")).toBeNull());
    expect(page.api.callsTo("DELETE", "/api/locations/2")).toHaveLength(1);
    expect(screen.getByRole("button", { name: /^All locations/ })).toHaveAttribute("aria-pressed", "true");
  });

  it("keeps a location when the server refuses deletion", async () => {
    const page = openInventory({
      api: (api) => api.delete("/api/locations/2", respond(409, { message: "This location still has stock." })),
    });
    await page.user.click(await screen.findByLabelText("Inventory by location"));
    await page.user.click(await screen.findByTestId("manage-retail-location-2"));
    const dialog = within(screen.getByRole("dialog"));
    await page.user.click(dialog.getByRole("button", { name: "Delete location" }));
    await page.user.click(dialog.getByRole("button", { name: "Delete location" }));
    await waitFor(() => expect(screen.getByText("Could not update location")).toBeTruthy());
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByTestId("manage-retail-location-2")).toBeTruthy();
  });

  it.each(["View Only", "Create Only"])("hides location management for %s", async (role) => {
    openInventory({ role });
    await screen.findByRole("button", { name: /^City Mall/ });
    expect(screen.queryByTestId("manage-retail-location-2")).toBeNull();
    expect(screen.queryByTestId("button-create-retail-location")).toBeNull();
  });
});
