import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { openPos } from "./retailPosPage";
import { JEANS, SHIRT } from "./retailPosFixtures";

const items = "/api/pos/retail/items";
function browse() {
  return openPos({
    api: (api) =>
      api.get(items, ({ query }) => {
        const filtered = query.get("category") === "Bottoms" || query.get("color") === "Black";
        const next = query.get("offset") === "60";
        return {
          items: filtered || next ? [JEANS] : [SHIRT],
          more: !next && !filtered,
          facets: query.has("facets")
            ? { category: ["Tops", "Bottoms"], brand: ["Coast"], size: ["M", "32"], color: ["Blue", "Black"] }
            : undefined,
        };
      }),
  });
}
describe("Retail POS browsing", () => {
  it("pages through stock, resets the page on category selection and combines exact filters", async () => {
    const page = browse();
    await page.user.click(await screen.findByRole("button", { name: "Next products" }));
    await screen.findByRole("button", { name: /Add Slim Jeans/ });
    await page.user.click(screen.getByRole("button", { name: "Bottoms" }));
    await waitFor(() => expect(page.api.callsTo("GET", items).at(-1)?.query.get("category")).toBe("Bottoms"));
    expect(page.api.callsTo("GET", items).at(-1)?.query.get("offset")).toBe("0");
    await page.user.click(screen.getByRole("button", { name: /Filters/ }));
    const dialog = within(await screen.findByRole("dialog"));
    await page.user.selectOptions(dialog.getByLabelText("Color"), "Black");
    await waitFor(() => expect(page.api.callsTo("GET", items).at(-1)?.query.get("color")).toBe("Black"));
    expect(page.api.callsTo("GET", items).at(-1)?.query.get("category")).toBe("Bottoms");
    await page.user.click(dialog.getByRole("button", { name: "Clear all" }));
    await page.user.click(dialog.getByRole("button", { name: "Done" }));
    await screen.findByRole("button", { name: /Add Linen Shirt/ });
  });
  it("focuses search, opens notes and respects modal focus", async () => {
    browse();
    await screen.findByRole("button", { name: /Add Linen Shirt/ });
    fireEvent.keyDown(document.body, { key: "n", altKey: true });
    expect(screen.getByTestId("retail-pos-notes")).toBeInTheDocument();
    screen.getByTestId("retail-pos-notes").focus();
    fireEvent.keyDown(document.body, { key: "F2" });
    expect(screen.getByTestId("retail-pos-scan")).toHaveFocus();
    fireEvent.keyDown(document.body, { key: "i", altKey: true });
    await screen.findByRole("dialog");
    fireEvent.keyDown(document.body, { key: "n", altKey: true });
    expect(screen.getByTestId("retail-pos-notes")).toBeInTheDocument();
  });
});
