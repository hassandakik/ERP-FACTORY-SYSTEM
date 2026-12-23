/** Editing and importing the French product names, without touching the English ones. */
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FactoryFrenchCatalogManager } from "@/components/FactoryFrenchCatalogManager";
import type { FrenchCatalogRow, PreviewRow } from "@/components/FactoryFrenchCatalogManagerHelpers";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import { spreadsheet } from "../spreadsheets";

const CATALOG = "/api/factory/french-catalog";

const SHIRT: FrenchCatalogRow = {
  id: 1,
  articleCode: "A-1",
  nameEn: "Shirt",
  nameAr: null,
  nameFr: "Chemise",
  descriptionEn: null,
  descriptionAr: null,
  descriptionFr: null,
  categoryId: 7,
  categoryNameEn: "Tops",
  categoryNameAr: null,
  categoryNameFr: "Hauts",
};
const SHOE: FrenchCatalogRow = {
  ...SHIRT,
  id: 2,
  articleCode: "A-2",
  nameEn: "Shoe",
  nameFr: null,
  categoryId: null,
  categoryNameFr: null,
};

const READY: PreviewRow = {
  rowNumber: 2,
  articleCode: "A-2",
  nameFr: "Chaussure",
  categoryNameFr: null,
  descriptionFr: null,
  productId: 2,
  categoryId: null,
  status: "ready",
};

async function catalog(api?: RenderPageOptions["api"]) {
  const page = renderPage(<FactoryFrenchCatalogManager />, {
    language: "fr",
    role: "Company Owner",
    appMode: "factory",
    api: (fake) => {
      fake.get(CATALOG, [SHIRT, SHOE]);
      api?.(fake);
    },
  });
  await page.user.click(await screen.findByRole("button", { name: "Gérer les traductions françaises" }));
  return page;
}

const importInput = () => screen.getByLabelText(/Importer Excel/);

beforeEach(() => {
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:workbook");
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

describe("French catalog", () => {
  it("is only offered in French", async () => {
    renderPage(<FactoryFrenchCatalogManager />, { language: "en" });
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("filters, edits a product with its category and reloads", async () => {
    const page = await catalog((api) => {
      api.patch(`${CATALOG}/products/1`, { ok: true });
      api.patch(`${CATALOG}/categories/7`, { ok: true });
    });
    const missing = await screen.findByRole("row", { name: /A-2 Shoe/ });
    expect(missing).toHaveTextContent("Manquante");
    await page.user.click(screen.getByRole("combobox", { name: "Statut de traduction" }));
    await page.user.click(await screen.findByRole("option", { name: "Traduction manquante" }));
    await page.user.type(screen.getByPlaceholderText(/Rechercher code/), "sh{Enter}");
    await waitFor(() => {
      const last = page.api.callsTo("GET", CATALOG).at(-1);
      expect([last?.query.get("status"), last?.query.get("q")]).toEqual(["missing", "sh"]);
    });

    await page.user.click(within(await screen.findByRole("row", { name: /A-1 Shirt/ })).getByRole("button"));
    const dialog = await screen.findByRole("dialog", { name: "Modifier la traduction française" });
    const name = within(dialog).getByLabelText("Nom français");
    await page.user.clear(name);
    await page.user.type(name, "Chemisier");
    await page.user.clear(within(dialog).getByLabelText("Catégorie française"));
    await page.user.type(within(dialog).getByLabelText("Catégorie française"), "Vêtements");
    await page.user.type(within(dialog).getByLabelText("Description française"), "Coton");
    await page.user.click(within(dialog).getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    expect(page.writes()).toEqual([
      { method: "PATCH", path: `${CATALOG}/products/1`, body: { nameFr: "Chemisier", descriptionFr: "Coton" } },
      { method: "PATCH", path: `${CATALOG}/categories/7`, body: { nameFr: "Vêtements" } },
    ]);
  });

  it("keeps the editor open when the save is refused, and cancels without saving", async () => {
    const page = await catalog((api) => api.patch(`${CATALOG}/products/2`, respond(400, { message: "Nom trop long" })));
    await page.user.click(within(await screen.findByRole("row", { name: /A-2 Shoe/ })).getByRole("button"));
    const dialog = await screen.findByRole("dialog", { name: "Modifier la traduction française" });
    await page.user.click(within(dialog).getByRole("button", { name: "Enregistrer" }));
    expect(await screen.findByText("Nom trop long")).toBeInTheDocument();
    await page.user.click(within(dialog).getByRole("button", { name: "Annuler" }));
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    expect(page.writes()).toHaveLength(1);
  });

  it("imports only the rows that match a product", async () => {
    let refuse = true;
    const page = await catalog((api) => {
      api.post(`${CATALOG}/import/preview`, {
        rows: [READY, { ...READY, rowNumber: 3, articleCode: "X", productId: null, status: "unknown" }],
        readyRows: 1,
      });
      api.post(`${CATALOG}/import/apply`, () =>
        refuse ? respond(500, { message: "Base occupée" }) : { updatedProducts: 1, updatedCategories: 0 }
      );
    });
    await page.user.upload(importInput(), await spreadsheet("fr.xlsx", [{ code: "A-2" }]));
    expect(await screen.findByText("1 prêtes · 1 inconnues")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Appliquer les lignes valides" }));
    expect(await screen.findByText("Base occupée")).toBeInTheDocument();
    refuse = false;
    await page.user.click(screen.getByRole("button", { name: "Appliquer les lignes valides" }));
    await waitFor(() => expect(screen.queryByText("1 prêtes · 1 inconnues")).not.toBeInTheDocument());
    expect(page.sent("POST", `${CATALOG}/import/apply`)).toEqual([{ rows: [READY] }, { rows: [READY] }]);
  });

  it("reports a list, workbook or template that cannot be loaded", async () => {
    const page = await catalog((api) => {
      api.get(CATALOG, respond(500, { message: "Liste indisponible" }));
      api.post(`${CATALOG}/import/preview`, respond(400, { message: "Fichier illisible" }));
      api.get(`${CATALOG}/template`, respond(500, { message: "Modèle indisponible" }));
    });
    expect(await screen.findByText("Liste indisponible")).toBeInTheDocument();
    await page.user.upload(importInput(), await spreadsheet("fr.xlsx", [{ code: "A-2" }]));
    expect(await screen.findByText("Fichier illisible")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: /Modèle Excel/ }));
    expect(await screen.findByText(/Modèle indisponible/)).toBeInTheDocument();
    expect(page.sent("POST", `${CATALOG}/import/apply`)).toEqual([]);
  });
});
