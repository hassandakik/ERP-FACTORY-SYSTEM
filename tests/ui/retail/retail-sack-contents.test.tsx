/** Sack Management: recording what is inside a sack, reviewing the cost split and submitting it to stock. */
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { SackItem } from "@/pages/retail/retailSackContentsForm";
import type { Intake } from "@/pages/retail/useSackIntakeQueries";
import { respond, type RenderedPage, type RenderPageOptions } from "../pageHarness";
import { answer, openSack, openSacks, sack, SACK } from "./retail-sack-page";

const CONTENTS = `${SACK}/contents`;
const item = (rowNumber: number, fields: Partial<SackItem> = {}): SackItem => ({
  rowNumber,
  name: `Shirt ${rowNumber}`,
  category: "Shirts",
  brand: "Zara",
  size: "M",
  color: "Blue",
  quantity: 2,
  sellingPrice: 15,
  sku: "",
  barcode: "",
  imageUrls: [],
  ...fields,
});

async function openContents(record: Intake, options: RenderPageOptions = {}) {
  const page = await openSacks([record], options);
  await openSack(page);
  await screen.findByRole("heading", { name: "Sack items" });
  return page;
}
const box = (name: string) => screen.getByRole("textbox", { name });
async function type(page: RenderedPage, name: string, value: string) {
  await page.user.clear(box(name));
  await page.user.type(box(name), value);
}
const rowOf = async (name: RegExp) => within(await screen.findByRole("row", { name }));

describe("sack contents by hand", () => {
  it("adds a product once its name, category and quantity are usable", async () => {
    const record = sack();
    const page = await openContents(record, {
      api: (api) => {
        api.post(CONTENTS, () => {
          record.contents = [item(1, { name: "Linen shirt", quantity: 4 })];
          record.version = 2;
          return record;
        });
      },
    });
    const add = screen.getByRole("button", { name: "Add item" });
    expect(add).toBeDisabled();
    await type(page, "Item name", " Linen shirt ");
    await type(page, "Category", "Shirts");
    await type(page, "Quantity", "0");
    expect(add).toBeDisabled();
    await type(page, "Quantity", "4");
    await type(page, "Selling price (USD)", "12.50");
    await page.user.clear(box("Color"));
    await page.user.click(add);
    expect(await screen.findByText("Sack contents saved.")).toBeInTheDocument();
    expect(page.sent("POST", CONTENTS)).toEqual([
      {
        kind: "append",
        source: "manual",
        expectedVersion: 1,
        requestId: expect.any(String),
        lines: [
          {
            name: "Linen shirt",
            category: "Shirts",
            brand: "Other / No Brand",
            size: "One Size",
            color: "Default",
            quantity: 4,
            sellingPrice: 12.5,
            sku: "",
            barcode: "",
            description: "",
            imageUrls: [],
          },
        ],
      },
    ]);
    expect(await screen.findByText("Linen shirt")).toBeInTheDocument();
    expect(screen.getByText("5.000000")).toBeInTheDocument();
    expect(box("Item name")).toHaveValue("");
  });

  it("repeats the same request id when a failed save is tried again", async () => {
    let broken = true;
    const page = await openContents(sack(), {
      api: (api) => {
        api.post(CONTENTS, () => (broken ? respond(503, { message: "Try later" }) : sack({ version: 2 })));
      },
    });
    await type(page, "Item name", "Belt");
    await type(page, "Category", "Accessories");
    await page.user.click(screen.getByRole("button", { name: "Add item" }));
    expect(await screen.findByText(/Try later/)).toBeInTheDocument();
    expect(box("Item name")).toHaveValue("Belt");
    broken = false;
    await page.user.click(screen.getByRole("button", { name: "Add item" }));
    await screen.findByText("Sack contents saved.");
    const [first, second] = page.sent("POST", CONTENTS);
    expect(second).toEqual(first);
  });

  it("edits and removes a saved item", async () => {
    const record = sack({ version: 3, contents: [item(1), item(2, { description: "Soft", sku: "S-2" })] });
    const page = await openContents(record, {
      api: (api) => {
        api.post(CONTENTS, ({ body }) => {
          const { kind } = body as { kind: string };
          record.version += 1;
          record.contents = kind === "remove" ? [item(2)] : [item(1), item(2, { quantity: 5 })];
          return record;
        });
      },
    });
    await page.user.click((await rowOf(/Shirt 2/)).getByRole("button", { name: "Edit" }));
    expect(screen.getByRole("heading", { name: "Edit item #2" })).toBeInTheDocument();
    expect(box("Description")).toHaveValue("Soft");
    await page.user.click(screen.getByRole("button", { name: "Cancel edit" }));
    expect(box("Item name")).toHaveValue("");

    await page.user.click((await rowOf(/Shirt 2/)).getByRole("button", { name: "Edit" }));
    await type(page, "Quantity", "5");
    await page.user.click(screen.getByRole("button", { name: "Save changes" }));
    await screen.findByText("Sack contents saved.");
    await waitFor(async () => expect((await rowOf(/Shirt 1/)).getByRole("button", { name: "Remove" })).toBeEnabled());

    await page.user.click((await rowOf(/Shirt 1/)).getByRole("button", { name: "Remove" }));
    await answer(page, "Remove this item from the sack?", "Cancel");
    expect(page.sent("POST", CONTENTS)).toHaveLength(1);
    await page.user.click((await rowOf(/Shirt 1/)).getByRole("button", { name: "Remove" }));
    await answer(page, "Remove this item from the sack?", "Remove item");
    await waitFor(() => expect(screen.queryByText("Shirt 1")).toBeNull());
    expect(page.sent("POST", CONTENTS)).toEqual([
      expect.objectContaining({
        kind: "edit",
        rowNumber: 2,
        expectedVersion: 3,
        line: expect.objectContaining({ quantity: 5, sku: "S-2" }),
      }),
      { kind: "remove", rowNumber: 1, expectedVersion: 4, requestId: expect.any(String) },
    ]);
  });

  it("searches and pages through a full sack", async () => {
    const contents = Array.from({ length: 51 }, (_, index) =>
      item(index + 1, index === 50 ? { color: "Crimson" } : {})
    );
    const page = await openContents(sack({ contents }));
    await screen.findByText("Shirt 1");
    expect(screen.queryByText("Shirt 51")).toBeNull();
    await page.user.click(screen.getAllByRole("button", { name: "Next" })[1]);
    expect(await screen.findByText("Shirt 51")).toBeInTheDocument();
    await page.user.click(screen.getAllByRole("button", { name: "Previous" })[1]);
    expect(await screen.findByText("Shirt 1")).toBeInTheDocument();
    await page.user.type(screen.getByPlaceholderText("Search saved items"), "crimson");
    expect(await screen.findByText("Shirt 51")).toBeInTheDocument();
    expect(screen.queryByText("Shirt 1")).toBeNull();
  });

  it("attaches photos and drops one again", async () => {
    let uploads = 0;
    const page = await openContents(sack(), {
      api: (api) => {
        api.post("/api/files/upload", () => (uploads++ ? respond(413, { message: "Disk is full" }) : { id: 501 }));
      },
    });
    const photo = new File(["x"], "front.gif", { type: "image/gif" });
    await page.user.upload(screen.getByLabelText(/^Item photos/), photo);
    expect(await screen.findByRole("img", { name: "Item photo" })).toHaveAttribute("src", "/api/retail/media/501");
    await page.user.upload(screen.getByLabelText(/^Item photos/), photo);
    expect(await screen.findByText("Disk is full")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Remove" }));
    expect(screen.queryByRole("img", { name: "Item photo" })).toBeNull();
  });
});

describe("sack contents from a file", () => {
  const csv = (...lines: string[]) =>
    new File([["Category,Brand,Size,Color,Quantity,Selling Price,Barcode", ...lines].join("\n")], "contents.csv");
  const chooseFile = (page: RenderedPage, file: File) =>
    page.user.upload(screen.getByLabelText("Import items from Excel"), file);

  it("appends every row with the file's fingerprint", async () => {
    const record = sack();
    const page = await openContents(record, {
      api: (api) => {
        api.post(CONTENTS, () => sack({ version: 2 }));
      },
    });
    await chooseFile(page, csv("Shirts,Zara,M,Blue,3,20,ZR-1", "Dresses,Mango,S,Red,2,35,"));
    expect(await screen.findByText(/contents\.csv · 2 rows · 5 pieces · 0 invalid/)).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Append 2 rows" }));
    await screen.findByText("Sack contents saved.");
    expect(page.sent("POST", CONTENTS)).toEqual([
      {
        kind: "append",
        source: "excel",
        fileDigest: expect.stringMatching(/^[0-9a-f]{64}$/),
        expectedVersion: 1,
        requestId: expect.any(String),
        lines: [
          expect.objectContaining({ category: "Shirts", quantity: 3, sellingPrice: 20, barcode: "ZR-1" }),
          expect.objectContaining({ category: "Dresses", quantity: 2, sellingPrice: 35 }),
        ],
      },
    ]);
    expect(screen.queryByText(/contents\.csv/)).toBeNull();
  });

  it("names the invalid rows, and refuses a file without the right columns", async () => {
    const page = await openContents(sack());
    await chooseFile(page, csv("Shirts,Zara,M,Blue,-3,20,"));
    expect(await screen.findByText(/^Excel row 2:/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Append 1 rows" })).toBeDisabled();
    await page.user.click(screen.getByRole("button", { name: "Clear file" }));
    expect(screen.queryByText(/^Excel row 2:/)).toBeNull();
    await chooseFile(page, new File(["Colour\nred"], "other.csv"));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });
});

describe("submitting a counted sack", () => {
  const ALLOCATION = `${SACK}/allocation`;
  const plan = (rows: number, version = 5) => ({
    version,
    fingerprint: "plan-1",
    locationId: 5,
    baseTotal: "20.00",
    quantity: rows * 2,
    itemRows: rows,
    averageCost: "5.000000",
    ledgerValue: "19.99",
    allocation: {
      lines: Array.from({ length: rows }, (_, index) => ({
        rowNumber: index + 1,
        quantity: 2,
        unitCostFloor: "5.000000",
        higherCostQuantity: 0,
        totalCost: `${index + 1}.000000`,
      })),
    },
  });
  const pending = (fields: Partial<Intake> = {}) =>
    sack({ status: "pending", version: 5, contents: [item(1), item(2)], ...fields });
  const review = async (page: RenderedPage) =>
    page.user.click(await screen.findByRole("button", { name: "Review saved allocation" }));

  it("shows the cost split, then moves the sack into receiving stock", async () => {
    const record = pending();
    const page = await openContents(record, {
      api: (api) => {
        api.get(ALLOCATION, plan(2));
        api.post(`${SACK}/submit`, () => Object.assign(record, { status: "submitted", version: 6, quantity: 4 }));
      },
    });
    await review(page);
    expect(await screen.findByText("19.99")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Submit sack" }));
    const prompt = await answer(page, "Submit this counted sack to receiving inventory?", "Submit sack");
    expect(prompt).toHaveTextContent("physical count of 4 pieces. USD 19.99");
    expect(await screen.findByText(/Submitted to receiving inventory · 4 pieces/)).toBeInTheDocument();
    expect(page.sent("POST", `${SACK}/submit`)).toEqual([
      { expectedVersion: 5, allocationFingerprint: "plan-1", confirmPhysicalCount: true },
    ]);
  });

  it("pages through a long allocation, and shows a refused submission", async () => {
    const page = await openContents(pending(), {
      api: (api) => {
        api.get(ALLOCATION, plan(51));
        api.post(`${SACK}/submit`, respond(409, { message: "Allocation changed" }));
      },
    });
    await review(page);
    // A line the saved contents no longer hold is named by its row.
    expect(await screen.findByText("Row #50")).toBeInTheDocument();
    await page.user.click(screen.getAllByRole("button", { name: "Next" })[2]);
    expect(await screen.findByText("Row #51")).toBeInTheDocument();
    expect(screen.getByText("Page 2 of 2")).toBeInTheDocument();
    await page.user.click(screen.getAllByRole("button", { name: "Previous" })[2]);
    expect(await screen.findByText("Row #50")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Submit sack" }));
    await answer(page, "Submit this counted sack to receiving inventory?", "Submit sack");
    expect(await screen.findByText(/Allocation changed/)).toBeInTheDocument();
  });

  it("explains a failed calculation and can calculate again", async () => {
    let broken = true;
    const page = await openContents(pending({ submissionAvailable: false }), {
      api: (api) => {
        api.get(ALLOCATION, () => (broken ? respond(409, { message: "Cost is missing" }) : plan(2)));
      },
    });
    expect(await screen.findByText(/^Stock submission is disabled/)).toBeInTheDocument();
    await review(page);
    expect(await screen.findByText("Cost is missing")).toBeInTheDocument();
    broken = false;
    await review(page);
    await waitFor(() => expect(screen.getByRole("button", { name: "Submit sack" })).toBeDisabled());
  });
});
