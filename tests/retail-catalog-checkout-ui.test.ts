import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCheckout } from "../client/public/catalog/catalog-checkout.mjs";

const html = readFileSync(new URL("../client/public/catalog/index.html", import.meta.url), "utf8");
const item = { variant: 1, name: "Top", color: "Black", size: "L", available: true, availableQuantity: 3 };

describe("catalog cart and customer checkout", () => {
  let dom: JSDOM;
  const refresh = vi.fn();
  const renderCatalog = vi.fn();
  const fetchMock = vi.fn();

  function find<T extends HTMLElement = HTMLElement>(id: string) {
    return dom.window.document.getElementById(id) as T;
  }

  function setup() {
    const checkout = createCheckout({ key: "test-key", refresh, renderCatalog });
    checkout.update([item], true);
    checkout.add(item);
    find<HTMLButtonElement>("cart-open").click();
    const form = find<HTMLFormElement>("checkout");
    const fields = form.elements;
    (fields.namedItem("name") as HTMLInputElement).value = "Test Customer";
    (fields.namedItem("phone") as HTMLInputElement).value = "+96170123456";
    (fields.namedItem("area") as HTMLInputElement).value = "Beirut";
    return { checkout, form };
  }

  beforeEach(() => {
    vi.resetAllMocks();
    dom = new JSDOM(html, { url: "https://example.test/catalog/" });
    vi.stubGlobal("document", dom.window.document);
    vi.stubGlobal("FormData", dom.window.FormData);
    vi.stubGlobal("fetch", fetchMock);
    const dialog = find<HTMLDialogElement>("cart-dialog");
    dialog.showModal = vi.fn(() => {
      dialog.open = true;
    });
    dialog.close = vi.fn(() => {
      dialog.open = false;
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    dom.window.close();
  });

  it("requires a delivery address and preserves an unavailable selection", () => {
    const { checkout, form } = setup();
    expect(find("cart-open").textContent).toBe("Cart (1)");
    expect(find<HTMLDialogElement>("cart-dialog").open).toBe(true);
    const fulfillment = form.elements.namedItem("fulfillment") as HTMLSelectElement;
    fulfillment.value = "delivery";
    fulfillment.dispatchEvent(new dom.window.Event("change"));
    expect(find("address-label").hidden).toBe(false);
    expect((form.elements.namedItem("address") as HTMLTextAreaElement).required).toBe(true);
    checkout.update([{ ...item, available: false }], true);
    // The selection stays in the cart, capped by live stock (0 now), and blocks ordering.
    expect(find("cart-items").textContent).toContain("0 available (reduce quantity)");
    expect(find("checkout-status").textContent).toContain("Stock has changed");
    expect(find<HTMLButtonElement>("place-order").disabled).toBe(true);
  });

  it("retries an uncertain response with the same body, then shows the reservation", async () => {
    const { form } = setup();
    fetchMock.mockResolvedValueOnce({ status: 202 });
    find<HTMLButtonElement>("send-code").click();
    await vi.waitFor(() => expect(find("phone-verification-status").textContent).toContain("Check WhatsApp"));
    (form.elements.namedItem("otp") as HTMLInputElement).value = "123456";
    fetchMock.mockRejectedValueOnce(new Error("network"));
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ id: "order-reference", status: "pending", expires_at: "2026-12-17T15:00:00Z" }),
    });
    const submit = () => form.dispatchEvent(new dom.window.Event("submit", { cancelable: true }));
    submit();
    await vi.waitFor(() => expect(find("place-order").textContent).toBe("Retry order"));
    expect(find("checkout-status").textContent).toContain("Retry the same order");
    submit();
    await vi.waitFor(() => expect(find("receipt").hidden).toBe(false));
    expect(fetchMock.mock.calls[1][1].body).toBe(fetchMock.mock.calls[2][1].body);
    expect(find("receipt").textContent).toContain("order-reference");
    expect(find("receipt").textContent).toContain("Awaiting store approval");
    expect(find("cart-open").textContent).toBe("Cart (0)");
  });
});
