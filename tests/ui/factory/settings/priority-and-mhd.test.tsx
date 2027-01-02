/** Non-bale priority items, the MHD view manager, and the attendance PIN file. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { AttendanceMappingImport } from "@/pages/factory/factorysettings/AttendanceMappingImport";
import { MhdViewManager } from "@/pages/factory/factorysettings/MhdViewManager";
import { NonBalePriorityManager } from "@/pages/factory/factorysettings/NonBalePriorityManager";
import { renderPage, respond } from "../../pageHarness";
import { captureDownloads, sheetRows, workbookFile } from "../../settings/workbooks";

const factory = { role: "Admin", appMode: "factory", company: { companyType: "factory" } } as const;
afterEach(() => vi.restoreAllMocks());

describe("non-bale priority items", () => {
  const URL = "/api/factory/non-bale-priority-items";
  const products = [
    { id: 1, code: "T1", articleCode: "TOY", name: "Toys", weightKg: "5" },
    { id: 2, code: "B1", articleCode: null, name: "Bags", weightKg: "20" },
    { id: 3, code: "X1", articleCode: null, name: "Loose", weightKg: null },
  ];

  it("selects by filter and saves", async () => {
    let answer: object = respond(400, { message: "Locked" });
    const page = renderPage(<NonBalePriorityManager />, {
      ...factory,
      api: (api) => {
        api.get(URL, { selectedIds: [3], products, canEdit: true });
        api.put(URL, () => answer);
      },
    });
    const button = (name: string | RegExp) => screen.getByRole("button", { name });
    await page.user.click(button("Manage Non-Bale Priority Items"));
    expect(await screen.findByText("1 selected")).toBeInTheDocument();
    await page.user.type(screen.getByLabelText("Minimum KG"), "4");
    await page.user.type(screen.getByLabelText("Maximum KG"), "10");
    expect(screen.queryByRole("checkbox", { name: /Loose/ })).toBeNull();
    await page.user.click(button("Select All Filtered (1)"));
    expect(screen.getByText("2 selected")).toBeInTheDocument();
    await page.user.click(button("Deselect Filtered"));
    await page.user.click(button("Select All"));
    await page.user.click(screen.getByRole("checkbox", { name: /Toys/ }));
    await page.user.clear(screen.getByLabelText("Minimum KG"));
    await page.user.clear(screen.getByLabelText("Maximum KG"));
    await page.user.type(screen.getByLabelText("Search name or code"), "toy");
    await page.user.click(screen.getByRole("checkbox", { name: /Toys/ }));
    await page.user.click(button("Save"));
    expect(await screen.findByText(/Locked/)).toBeInTheDocument();
    answer = {};
    await page.user.click(button("Save"));
    expect(await screen.findByText("Non-bale items saved permanently")).toBeInTheDocument();
    expect(page.sent("PUT", URL).at(-1)).toEqual({ selectedIds: [2, 3, 1] });
  });

  it("keeps double sticker selections independent and saves or clears only that list", async () => {
    let doubleStickerIds = [2];
    const page = renderPage(<NonBalePriorityManager />, {
      ...factory,
      api: (api) => {
        api.get(URL, () => ({ selectedIds: [3], doubleStickerIds, products, canEdit: true }));
        api.put(URL, () => {
          doubleStickerIds = page.sent("PUT", URL).length === 1 ? [1, 2, 3] : [];
          return { doubleStickerIds };
        });
      },
    });
    const button = (name: string) => screen.getByRole("button", { name });
    await page.user.click(button("Manage Non-Bale Priority Items"));
    expect(await screen.findByRole("checkbox", { name: /Loose/ })).toBeChecked();
    await page.user.click(button("Double Sticker Printing"));
    expect(screen.getByRole("checkbox", { name: /Bags/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /Loose/ })).not.toBeChecked();
    await page.user.type(screen.getByLabelText("Search name or code"), "toy");
    expect(screen.queryByRole("checkbox", { name: /Bags/ })).toBeNull();
    await page.user.click(button("Select All"));
    await page.user.click(button("Save"));
    expect(await screen.findByText("Double sticker items saved permanently")).toBeInTheDocument();
    expect(page.sent("PUT", URL).at(-1)).toEqual({
      doubleStickerIds: [1, 2, 3],
      doubleStickerColorSlugs: [],
      doubleStickerExcludedIds: [],
    });
    await page.user.click(button("Deselect All"));
    await page.user.click(button("Save"));
    await waitFor(() =>
      expect(page.sent("PUT", URL).at(-1)).toEqual({
        doubleStickerIds: [],
        doubleStickerColorSlugs: [],
        doubleStickerExcludedIds: [],
      })
    );
    await waitFor(() => expect(button("Non-Bale Priority Items")).toBeEnabled());
    await page.user.clear(screen.getByLabelText("Search name or code"));
    await page.user.click(button("Non-Bale Priority Items"));
    expect(screen.getByRole("checkbox", { name: /Loose/ })).toBeChecked();
  });

  it("can exclude a filtered item without removing the no-color rule", async () => {
    const page = renderPage(<NonBalePriorityManager />, {
      ...factory,
      api: (api) => {
        api.get(URL, { selectedIds: [], products, canEdit: true });
        api.put(URL, {});
      },
    });
    const button = (name: string) => screen.getByRole("button", { name });
    await page.user.click(button("Manage Non-Bale Priority Items"));
    await screen.findByRole("checkbox", { name: /Toys/ });
    await page.user.click(button("Double Sticker Printing"));
    await page.user.click(screen.getByRole("checkbox", { name: /No assigned label color/ }));
    expect(screen.getByText("3 selected")).toBeInTheDocument();
    await page.user.type(screen.getByLabelText("Search name or code"), "toy");
    const toys = screen.getByRole("checkbox", { name: /Toys/ });
    expect(toys).toBeChecked();
    await page.user.click(button("Deselect Filtered"));
    expect(toys).not.toBeChecked();
    expect(screen.getByText("2 selected")).toBeInTheDocument();
    await page.user.click(button("Save"));
    await waitFor(() =>
      expect(page.sent("PUT", URL).at(-1)).toEqual({
        doubleStickerIds: [],
        doubleStickerColorSlugs: [null],
        doubleStickerExcludedIds: [1],
      })
    );
  });

  it("selects a custom label color and combines it with individual items without double counting", async () => {
    const coloredProducts = products.map((product) => ({
      ...product,
      labelDesignColor: product.id === 3 ? null : "no-bale",
    }));
    const labelColors = [{ slug: "no-bale", label: "No Bale", colorHex: "#222222" }];
    const page = renderPage(<NonBalePriorityManager />, {
      ...factory,
      api: (api) => {
        api.get(URL, {
          selectedIds: [3],
          doubleStickerIds: [],
          doubleStickerColorSlugs: [],
          products: coloredProducts,
          labelColors,
          canEdit: true,
        });
        api.put(URL, { doubleStickerIds: [3], doubleStickerExcludedIds: [1], doubleStickerColorSlugs: ["no-bale"] });
      },
    });
    await page.user.click(screen.getByRole("button", { name: "Manage Non-Bale Priority Items" }));
    await screen.findByRole("checkbox", { name: /Toys/ });
    await page.user.click(screen.getByRole("button", { name: "Double Sticker Printing" }));
    await page.user.click(screen.getByRole("checkbox", { name: /^No Bale 2$/ }));
    expect(screen.getByText("2 items qualify for two stickers")).toBeInTheDocument();
    const toys = screen.getByRole("checkbox", { name: /Toys/ });
    expect(toys).toBeChecked();
    await page.user.click(toys);
    expect(toys).not.toBeChecked();
    await page.user.click(screen.getByRole("checkbox", { name: /Loose/ }));
    expect(screen.getByText("2 items qualify for two stickers")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(page.sent("PUT", URL).at(-1)).toEqual({
        doubleStickerIds: [3],
        doubleStickerExcludedIds: [1],
        doubleStickerColorSlugs: ["no-bale"],
      })
    );
  });

  it("is read-only without permission, and can retry", async () => {
    let answer: object = respond(500, {});
    const page = renderPage(<NonBalePriorityManager />, { ...factory, api: (api) => api.get(URL, () => answer) });
    await page.user.click(screen.getByRole("button", { name: "Manage Non-Bale Priority Items" }));
    const retry = await screen.findByRole("button", { name: "Try again" });
    answer = { selectedIds: [], products, canEdit: false };
    await page.user.click(retry);
    expect(await screen.findByRole("checkbox", { name: /Bags/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Select All" })).toBeDisabled();
    await page.user.click(screen.getByRole("button", { name: "Double Sticker Printing" }));
    expect(screen.getByRole("checkbox", { name: /Bags/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });
});

describe("MHD view", () => {
  const URL = "/api/factory/mhd-view";
  const view = {
    revision: 4,
    updatedAt: "2026-05-01T08:00:00Z",
    canEdit: true,
    products: [
      { id: 1, articleCode: "A1", name: "Alpha" },
      { id: 2, articleCode: "B2", name: "Beta" },
    ],
    rows: [{ articleCode: "b2", itemName: "Second", sortOrder: 0 }],
    history: [
      { revision: 3, updatedAt: "2026-04-01T08:00:00Z", rows: [{ articleCode: "A1", itemName: "Old", sortOrder: 0 }] },
    ],
  };
  const HEADER = ["Article Code", "Item Name"];

  it("checks an uploaded order before it can be published", async () => {
    const answers: object[] = [respond(409, { message: "Someone published first" }), {}];
    const page = renderPage(<MhdViewManager />, {
      ...factory,
      api: (api) => {
        api.get(URL, view);
        api.put(URL, () => answers.shift() ?? {});
      },
    });
    const input = await screen.findByTestId("input-mhd-view-excel");
    const upload = async (rows: unknown[][]) => page.user.upload(input, await workbookFile(rows));
    await upload([["Code", "Name"]]);
    expect(await screen.findByText(/must have exactly|two columns|columns/i)).toBeInTheDocument();
    await upload([HEADER, ["A1", ""], ["a1", "Twice"], ["ZZ", "?"], ["", "No code"], ["B2", "x".repeat(251)]]);
    for (const problem of [
      "Row 3: Duplicate Article Code a1.",
      "Row 4: Unknown Article Code ZZ.",
      "Row 5: Article Code is required.",
      "Row 6: Item Name is too long.",
    ]) {
      expect(await screen.findByText(problem)).toBeInTheDocument();
    }
    const publish = () => screen.getByRole("button", { name: /^Publish/ });
    expect(publish()).toBeDisabled();
    await upload([HEADER, ["B2", "Second"], ["a1", ""]]);
    await waitFor(() => expect(publish()).toBeEnabled());
    expect(within(screen.getByRole("table")).getByText("Alpha")).toBeInTheDocument();
    await page.user.click(publish());
    expect(await screen.findByText(/Someone published first/)).toBeInTheDocument();
    await page.user.click(publish());
    await waitFor(() => expect(screen.queryByRole("table")).toBeNull());
    expect(page.sent("PUT", URL).at(-1)).toEqual({
      rows: [
        { articleCode: "B2", itemName: "Second" },
        { articleCode: "a1", itemName: "" },
      ],
      expectedRevision: 4,
    });
  });

  it("refuses other files and empty lists, and can restore the previous order", async () => {
    const page = renderPage(<MhdViewManager />, { ...factory, api: (api) => api.get(URL, view) });
    const input = await screen.findByTestId("input-mhd-view-excel");
    await page.user.upload(input, await workbookFile([HEADER]));
    expect(await screen.findByRole("button", { name: /^Publish/ })).toBeDisabled();
    await page.user.upload(input, await workbookFile([HEADER, ["A1", ""]], "big.csv.xlsx"));
    await page.user.upload(input, new File(["not a workbook"], "broken.xlsx"));
    await waitFor(() => expect(screen.queryByRole("table")).toBeNull());
    await page.user.click(await screen.findByRole("button", { name: /previous/i }));
    expect(screen.getByRole("cell", { name: "Old" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Publish/ })).toBeEnabled();
  });

  it("downloads the products in their saved order", async () => {
    const downloads = captureDownloads();
    const page = renderPage(<MhdViewManager />, { ...factory, api: (api) => api.get(URL, view) });
    await screen.findByTestId("input-mhd-view-excel");
    await page.user.click(screen.getByRole("button", { name: /template/i }));
    await waitFor(() => expect(downloads).toHaveLength(1));
    await page.user.click(screen.getByRole("button", { name: /current/i }));
    await waitFor(() => expect(downloads).toHaveLength(2));
    expect(await sheetRows(downloads[0].blob)).toEqual([HEADER]);
    expect((await sheetRows(downloads[1].blob)).slice(1).map((row) => row[0])).toEqual(["B2", "A1"]);
  });

  it("shows why it could not be loaded", async () => {
    renderPage(<MhdViewManager />, { ...factory, api: (api) => api.get(URL, respond(403, { message: "No access" })) });
    expect(await screen.findByText(/No access/)).toBeInTheDocument();
    expect(screen.queryByTestId("input-mhd-view-excel")).toBeNull();
  });
});

describe("attendance PIN file", () => {
  const HEADER = "device_user_id,kind,person_id";
  const person = {
    id: 1,
    workerId: null,
    employeeId: null,
    workerName: null,
    employeeFirstName: null,
    employeeLastName: null,
  };
  function open(ok = true) {
    const link = vi.fn(async () => ok);
    const page = renderPage(
      <AttendanceMappingImport
        disabled={false}
        exportName="pins.csv"
        link={link}
        mappings={[
          { ...person, deviceUserId: "007", active: true, workerId: 12 },
          { ...person, deviceUserId: "8", active: true, employeeId: 4 },
          { ...person, deviceUserId: "9", active: false, workerId: 5 },
        ]}
      />,
      factory
    );
    return {
      page,
      link,
      box: screen.getByRole<HTMLTextAreaElement>("textbox"),
      run: screen.getByRole("button", { name: /import/i }),
    };
  }

  it("keeps leading zeroes in both directions", async () => {
    const downloads = captureDownloads();
    const { page, link, box, run } = open();
    const text = `${HEADER}\r\n"007",worker,12\r\n"8",employee,4`;
    await page.user.click(screen.getByRole("button", { name: /export/i }));
    expect(await downloads[0].blob.text()).toBe(text);
    await page.user.upload(
      screen.getByLabelText(/import.*csv/i),
      new File(["\uFEFF" + text], "pins.csv", { type: "text/csv" })
    );
    await waitFor(() => expect(box.value).toContain("007"));
    await page.user.click(run);
    expect(link).toHaveBeenCalledWith([
      { deviceUserId: "007", kind: "worker", personId: 12 },
      { deviceUserId: "8", kind: "employee", personId: 4 },
    ]);
    await waitFor(() => expect(box).toHaveValue(""));
  });

  it.each([
    ["another header", "pin,kind,id\n1,worker,2"],
    ["no rows", HEADER],
    ["an unknown kind", `${HEADER}\n1,guest,2`],
    ["a bad id", `${HEADER}\n1,worker,0`],
    ["a repeated PIN", `${HEADER}\n1,worker,2\n1,worker,3`],
    ["a missing column", `${HEADER}\n1,worker`],
  ])("refuses %s", async (_case, text) => {
    const { page, link, box, run } = open();
    await page.user.click(box);
    await page.user.paste(text);
    await page.user.click(run);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(link).not.toHaveBeenCalled();
    expect(box).toHaveValue(text);
  });

  it("refuses a file that is too large, and keeps the text when linking fails", async () => {
    const { page, box, run } = open(false);
    const picker = screen.getByLabelText(/import.*csv/i);
    await page.user.upload(picker, new File(["x".repeat(128 * 1024 + 1)], "pins.csv", { type: "text/csv" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    await page.user.click(box);
    await page.user.paste(`${HEADER}\n1,worker,2`);
    await page.user.click(run);
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(box).not.toHaveValue("");
  });
});
