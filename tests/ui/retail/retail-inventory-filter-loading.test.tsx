/**
 * Retail inventory filtering: while the next filtered page loads, the current
 * cards (and their photos) stay mounted and the results are marked busy, rather
 * than the grid emptying and every photo re-downloading on each filter change.
 */
import { defined } from "@shared/defined";
import { act, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { RetailCatalogPage } from "@/pages/retail/retailInventoryTypes";
import { catalogPage, findCard, JACKET, openInventory, TEE } from "./retail-inventory-fixtures";

describe("Retail inventory filter loading", () => {
  it("keeps the current cards mounted until the filtered page arrives", async () => {
    let release: (() => void) | null = null;
    const page = openInventory({
      // Registered after the default products-page fake, so this one answers.
      api: (fake) =>
        fake.get("/api/retail/products-page", ({ query }) => {
          if (!query.get("search")) return catalogPage([JACKET, TEE]);
          return new Promise<RetailCatalogPage>((resolve) => {
            release = () => resolve(catalogPage([TEE]));
          });
        }),
    });
    await findCard("Linen Jacket");
    const jacketCard = defined(
      screen.getAllByTestId("retail-catalog-item").find((card) => card.querySelector('[title="Linen Jacket"]')),
      "...rySelector('[title='Linen Jacket']'))"
    );

    await page.user.type(screen.getByRole("searchbox", { name: "Search retail inventory" }), "tee");
    await waitFor(() =>
      expect(page.api.callsTo("GET", "/api/retail/products-page").at(-1)?.query.get("search")).toBe("tee")
    );
    // Same card element, still in the document, with the results marked as updating.
    expect(jacketCard.isConnected).toBe(true);
    expect(screen.getByRole("region", { name: "Inventory results" })).toHaveAttribute("aria-busy", "true");

    await act(async () => defined(release, "release")());
    await waitFor(() => expect(jacketCard.isConnected).toBe(false));
    await findCard("Cotton Tee");
    expect(screen.getByRole("region", { name: "Inventory results" })).toHaveAttribute("aria-busy", "false");
  });
});
