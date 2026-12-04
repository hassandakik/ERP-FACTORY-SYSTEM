/**
 * Bale product images: picking a product (with search), uploading images
 * (button and drop zone; non-images ignored), deleting after confirmation,
 * and the empty / error states of both panes.
 */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { ConfirmHost } from "@/components/ConfirmHost";
import BaleProductImages from "@/pages/factory/BaleProductImages";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import { FACTORY_AXE } from "../invoices/factoryTestKit";

const PRODUCTS = "/api/factory/bale-products";
const IMAGES = "/api/factory/bale-product-images";
const products = [
  { id: 7, code: "P7", articleCode: "HMD-101", name: "LADY DRESS" },
  { id: 8, code: "P8", articleCode: "HMS-202", name: "MENS SHIRT" },
];
const images = [
  { id: 31, url: "/img/31.png", fileName: "front.png" },
  { id: 32, url: "/img/32.png", fileName: null },
];

function open(options: RenderPageOptions = {}) {
  const { api, ...rest } = options;
  return renderPage(
    <>
      <BaleProductImages />
      <ConfirmHost />
    </>,
    {
      appMode: "factory",
      route: "/factory/bale-product-images",
      axe: FACTORY_AXE,
      ...rest,
      api: (fake) => {
        fake.get(PRODUCTS, products).get(IMAGES, images);
        api?.(fake);
      },
    }
  );
}

const png = (name: string) => new File(["png"], name, { type: "image/png" });

describe("Bale product images", () => {
  it("searches products and shows the chosen product's images", async () => {
    const page = open();
    await page.user.type(await screen.findByTestId("input-search-products"), "HMS");
    expect(screen.queryByTestId("button-product-7")).not.toBeInTheDocument();
    await page.user.clear(screen.getByTestId("input-search-products"));
    await page.user.click(screen.getByTestId("button-product-7"));
    expect(await screen.findByText("2 images")).toBeInTheDocument();
    expect(page.api.callsTo("GET", IMAGES)[0].query.get("articleCode")).toBe("HMD-101");
    expect(screen.getByRole("img", { name: "front.png" })).toHaveAttribute("src", "/img/31.png");
    expect(screen.getByRole("img", { name: "product image" })).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-back-to-products"));
    expect(screen.getByTestId("button-product-8")).toBeInTheDocument();
  });

  it("uploads chosen and dropped images, ignoring other files", async () => {
    const page = open({ api: (api) => api.post(IMAGES, { id: 33 }) });
    await page.user.click(await screen.findByTestId("button-product-7"));
    await screen.findByText("2 images");
    const front = png("back.png");
    await page.user.upload(screen.getByTestId("input-file-upload"), front);
    await waitFor(() => expect(page.sent("POST", IMAGES)).toHaveLength(1));
    const body = page.sent("POST", IMAGES)[0] as FormData;
    expect([body.get("image"), body.get("articleCode"), body.get("productId")]).toEqual([front, "HMD-101", "7"]);
    expect(await screen.findByText("Image uploaded")).toBeInTheDocument();

    const zone = screen.getByTestId("dropzone-images");
    fireEvent.dragOver(zone);
    fireEvent.dragLeave(zone);
    fireEvent.drop(zone, {
      dataTransfer: { files: [png("side.png"), new File(["x"], "notes.txt", { type: "text/plain" })] },
    });
    await waitFor(() => expect(page.sent("POST", IMAGES)).toHaveLength(2));
    expect((page.sent("POST", IMAGES)[1] as FormData).get("image")).toHaveProperty("name", "side.png");
  });

  it("shows the server's upload refusal", async () => {
    const page = open({ api: (api) => api.post(IMAGES, respond(413, { message: "Image too large" })) });
    await page.user.click(await screen.findByTestId("button-product-7"));
    await page.user.upload(await screen.findByTestId("input-file-upload"), png("huge.png"));
    expect(await screen.findByText("Image too large")).toBeInTheDocument();
  });

  it("deletes an image only after confirmation", async () => {
    const page = open({ api: (api) => api.delete(`${IMAGES}/:id`, { ok: true }) });
    await page.user.click(await screen.findByTestId("button-product-7"));
    await page.user.click(await screen.findByRole("button", { name: "Delete front.png" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Delete this image?")).toBeInTheDocument();
    await page.user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(page.writes()).toEqual([]);
    await page.user.click(screen.getByRole("button", { name: "Delete front.png" }));
    await page.user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(page.api.callsTo("DELETE", `${IMAGES}/31`)).toHaveLength(1));
    expect(await screen.findByText("Image deleted")).toBeInTheDocument();
  });

  it("shows the delete refusal", async () => {
    const page = open({ api: (api) => api.delete(`${IMAGES}/:id`, respond(409, { message: "Image in use" })) });
    await page.user.click(await screen.findByTestId("button-product-7"));
    await page.user.click(await screen.findByRole("button", { name: "Delete product image" }));
    await page.user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Delete" }));
    expect(await screen.findByText("Image in use")).toBeInTheDocument();
  });

  it("shows empty states and a product with no images", async () => {
    const page = open({ api: (api) => api.get(IMAGES, []) });
    expect(screen.getByText("Select a product to manage its images")).toBeInTheDocument();
    await page.user.type(await screen.findByTestId("input-search-products"), "zzz");
    expect(screen.getByText("No products found")).toBeInTheDocument();
    await page.user.clear(screen.getByTestId("input-search-products"));
    await page.user.click(screen.getByTestId("button-product-8"));
    expect(await screen.findByText("No images yet. Upload the first one above.")).toBeInTheDocument();
  });

  it("offers a retry when products or images fail to load", async () => {
    let fail = true;
    const page = open({
      api: (api) => api.get(PRODUCTS, () => (fail ? respond(500, {}) : products)).get(IMAGES, respond(500, {})),
    });
    await page.user.click(await screen.findByRole("button", { name: "Try again" }));
    fail = false;
    await page.user.click(await screen.findByRole("button", { name: "Try again" }));
    await page.user.click(await screen.findByTestId("button-product-7"));
    expect(await screen.findByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});
