/**
 * Retail POS under cashier speed: rapid typing sends one debounced search,
 * the current results stay on screen while the next search loads, quick
 * barcode scans add each scanned variant, and a price override being typed
 * survives the screen switching between the desktop and phone layouts.
 */
import { defined } from "@shared/defined";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { respond } from "../pageHarness";
import { addToSale, openPos, scanFieldFocused } from "./retailPosPage";
import { JEANS, SHIRT } from "./retailPosFixtures";
import { emulateViewport } from "../viewport";

const ITEMS = "/api/pos/retail/items";

describe("Retail POS search, scans and layout switches", () => {
  it("sends one search for rapid typing and keeps the current results while it loads", async () => {
    let release: (() => void) | null = null;
    const page = openPos({
      api: (api) =>
        api.get(ITEMS, ({ query }) => {
          const search = query.get("search") ?? "";
          if (!search) return [SHIRT, JEANS];
          return new Promise((resolve) => {
            release = () => resolve([JEANS]);
          });
        }),
    });
    await screen.findByRole("button", { name: /Add Linen Shirt/ });
    const input = screen.getByTestId("retail-pos-scan");
    for (const value of ["s", "sl", "sli", "slim"]) fireEvent.change(input, { target: { value } });

    await waitFor(() => expect(page.api.callsTo("GET", ITEMS).filter((c) => c.query.get("search"))).toHaveLength(1));
    expect(
      defined(page.api.callsTo("GET", ITEMS).at(-1), "page.api.callsTo('GET', ITEMS).at(-1)").query.get("search")
    ).toBe("slim");
    // While "slim" is loading the cashier still sees (and can pick from) the previous list.
    expect(screen.queryByText("Loading variants…")).toBeNull();
    expect(screen.getByRole("button", { name: /Add Linen Shirt/ })).toBeInTheDocument();

    await act(async () => defined(release, "release")());
    await waitFor(() => expect(screen.queryByRole("button", { name: /Add Linen Shirt/ })).toBeNull());
    expect(screen.getByRole("button", { name: /Add Slim Jeans/ })).toBeInTheDocument();
  });

  it("adds every variant from back-to-back barcode scans", async () => {
    const page = openPos({
      api: (api) =>
        api.get("/api/pos/retail/barcodes/:barcode", ({ params }) =>
          params.barcode === SHIRT.barcode ? SHIRT : params.barcode === JEANS.barcode ? JEANS : respond(404, {})
        ),
    });
    await screen.findByRole("button", { name: /Add Linen Shirt/ });
    const input = screen.getByTestId("retail-pos-scan");
    for (const code of [SHIRT.barcode, JEANS.barcode, SHIRT.barcode]) {
      await page.user.type(input, `${code}{Enter}`);
      await waitFor(() => expect(input).toHaveValue(""));
    }
    await waitFor(() => expect(screen.getByTestId(`retail-grid-quantity-${SHIRT.variantId}`)).toHaveTextContent("2"));
    expect(screen.getByTestId(`retail-grid-quantity-${JEANS.variantId}`)).toHaveTextContent("1");
  });

  it("keeps a price override being typed when the layout switches between desktop and phone", async () => {
    const viewport = emulateViewport(1280, 900);
    const page = openPos();
    await addToSale(page, /Add Linen Shirt/);
    await page.user.click(screen.getByTestId(`retail-grid-rate-${SHIRT.variantId}`));
    const dialog = await screen.findByRole("dialog", { name: "Line discount / price override" });
    const value = within(dialog).getByTestId("retail-line-adjust-value");
    await page.user.clear(value);
    await page.user.type(value, "21.5");

    act(() => viewport.resize(390, 844));
    act(() => viewport.resize(1280, 900));
    act(() => viewport.resize(390, 844));

    const after = await screen.findByRole("dialog", { name: "Line discount / price override" });
    expect(within(after).getByTestId("retail-line-adjust-value")).toHaveValue("21.5");
    await page.user.type(within(after).getByTestId("retail-line-adjust-reason"), "Price match");
    await page.user.click(within(after).getByTestId("retail-line-adjust-apply"));
    await scanFieldFocused();
    await waitFor(() => expect(screen.getByTestId("cart-total")).toHaveTextContent("21.50"));
  });
});
