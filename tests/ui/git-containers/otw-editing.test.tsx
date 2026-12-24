/** Containers OTW: editing a container in its row and in the side panel. */
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useEscapeBack } from "@/hooks/use-escape-back";
import { choose, fill } from "../pageControls";
import { respond } from "../pageHarness";
import { openedRow, openOtw, row } from "./otwPage";

/** The workspace shell's own Escape, which leaves a focused field when there is no page to go back to. */
function WorkspaceEscape() {
  useEscapeBack(() => undefined, { priority: "app" });
  return null;
}

const PATCH = "/api/containers/:id/tracking";

describe("editing in the row", () => {
  it.each([
    ["Kasumbalesa", "Lubumbashi", { trackingLocation: "Lubumbashi" }],
    ["T100ABC", "t2xy", { numberPlate: "T2XY" }],
    ["Shop 1", "", { shopName: null }],
    ["NAHLI", "ALI", { agent: "ALI" }],
    ["Call first", "Wait", { trackingDescription: "Wait" }],
    ["BL77", "BL78", { blDocs: "BL78" }],
    ["$300", "350.5", { transportFee: "350.5" }],
    ["$500", "", { dutyFee: null }],
  ])("changes %s to '%s'", async (shown, typed, body) => {
    const page = openOtw();
    const cells = within(await openedRow(1));
    await page.user.click(cells.getByRole("button", { name: shown }));
    const input = cells.getByRole(/^\$/.test(shown) ? "spinbutton" : "textbox");
    fill(input, "nothing");
    fireEvent.keyDown(input, { key: "Escape" });
    expect(cells.getByRole("button", { name: shown })).toBeInTheDocument();
    await page.user.click(cells.getByRole("button", { name: shown }));
    const again = cells.getByRole(/^\$/.test(shown) ? "spinbutton" : "textbox");
    fill(again, typed);
    fireEvent.keyDown(again, { key: "Enter" });
    await waitFor(() => expect(page.sent("PATCH", PATCH)).toEqual([body]));
  });

  it("changes dates, the transporter and the documents", async () => {
    const page = openOtw([row(1, { docReceived: false, docsSentDate: null })]);
    const cells = within(await openedRow(1));
    await page.user.click(cells.getByTitle("Click to set or edit ETA"));
    const eta = cells.getByLabelText("ETA");
    fill(eta, "2026-04-01");
    fireEvent.keyDown(eta, { key: "Enter" });
    await waitFor(() => expect(page.sent("PATCH", PATCH)).toEqual([{ eta: "2026-04-01", etaSource: "manual" }]));
    await page.user.click(cells.getByRole("button", { name: "01/03/26" }));
    const border = cells.getByLabelText("Border Date");
    fill(border, "");
    fireEvent.keyDown(border, { key: "Enter" });
    await waitFor(() => expect(page.sent("PATCH", PATCH).at(-1)).toEqual({ borderDate: null }));
    await page.user.click(cells.getByRole("button", { name: "FARHAT" }));
    await page.user.selectOptions(cells.getByRole("combobox", { name: "Transporter" }), "KDOUH");
    await waitFor(() => expect(page.sent("PATCH", PATCH).at(-1)).toEqual({ transporter: "KDOUH" }));
    await page.user.click(cells.getByRole("button", { name: "Docs" }));
    await waitFor(() =>
      expect(page.sent("PATCH", PATCH).at(-1)).toEqual({
        docReceived: true,
        docsSentDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      })
    );
    // Working inside a cell must not open the side panel.
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("clears an ETA and gives up on Escape", async () => {
    const page = openOtw();
    const cells = within(await openedRow(1));
    await page.user.click(cells.getByTitle("Click to set or edit ETA"));
    fireEvent.keyDown(cells.getByLabelText("ETA"), { key: "Escape" });
    await page.user.click(cells.getByTitle("Click to set or edit ETA"));
    fill(cells.getByLabelText("ETA"), "");
    fireEvent.blur(cells.getByLabelText("ETA"));
    await waitFor(() => expect(page.sent("PATCH", PATCH)).toEqual([{ eta: null }]));
  });

  it("does not save what was typed when Escape is pressed inside the workspace", async () => {
    render(<WorkspaceEscape />);
    const page = openOtw();
    const cells = within(await openedRow(1));
    for (const shown of ["NAHLI", "$300", "01/03/26"]) {
      await page.user.click(cells.getByRole("button", { name: shown }));
      const box = document.activeElement;
      if (!(box instanceof HTMLInputElement)) throw new Error("no editor opened");
      fill(box, { text: "Typed", number: "9", date: "2026-05-05" }[box.type] ?? "");
      await page.user.keyboard("{Escape}");
      expect(cells.getByRole("button", { name: shown })).toBeInTheDocument();
    }
    expect(page.writes()).toEqual([]);
  });

  it("says when a change in the row was refused", async () => {
    const page = openOtw([row(1)], {
      api: (api) => api.patch(PATCH, respond(403, { message: "Not your container" })),
    });
    const cells = within(await openedRow(1));
    await page.user.click(cells.getByRole("button", { name: "NAHLI" }));
    fill(cells.getByRole("textbox"), "ALI");
    fireEvent.keyDown(cells.getByRole("textbox"), { key: "Enter" });
    expect(await screen.findByText("Save failed")).toBeInTheDocument();
    expect(cells.getByRole("button", { name: "NAHLI" })).toBeInTheDocument();
  });
});

describe("the side panel", () => {
  it("saves every field, sending emptied ones as null", async () => {
    const page = openOtw([row(1, { isOverdue: true })]);
    await page.user.click(await openedRow(1));
    const panel = await screen.findByRole("dialog", { name: "CONT1" });
    await waitFor(() => expect(page.api.callsTo("GET", "/api/git/containers/1")).toHaveLength(1));
    const field = within(panel);
    expect(panel).toHaveTextContent("Max Offload Date12/03/26(+11d)");
    fill(field.getByLabelText("Shop Name"), "Shop 2");
    fill(field.getByLabelText("ETA DAS"), "2026-04-02");
    await choose(page, field.getByRole("combobox", { name: "Transporter" }), /TRH/);
    expect(panel).toHaveTextContent("Max Offload Date15/03/26(+14d)");
    fill(field.getByLabelText("Transport Fee ($)"), "450");
    fill(field.getByLabelText("Truck / Number Plate"), "");
    fill(field.getByLabelText("Location"), "Sakania");
    fill(field.getByLabelText("Border Date"), "2026-03-05");
    fill(field.getByLabelText("Declarant / Agent"), "ATLAS");
    fill(field.getByLabelText("Duty Fee ($)"), "700");
    await page.user.click(field.getByRole("switch", { name: "Docs Received" }));
    fill(field.getByLabelText("Docs Sent to Transporter"), "");
    fill(field.getByLabelText("Tracking Link"), "https://track.example/1");
    fill(field.getByLabelText("Notes"), "Late");
    fill(field.getByLabelText("BL Docs"), "BL80");
    await page.user.click(field.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(page.sent("PATCH", PATCH)).toEqual([
        {
          eta: "2026-04-02",
          status: "In Transit",
          transporter: "TRH",
          transportFee: "450",
          numberPlate: null,
          trackingLocation: "Sakania",
          borderDate: "2026-03-05",
          agent: "ATLAS",
          dutyFee: "700",
          docReceived: false,
          docsSentDate: null,
          trackingLink: "https://track.example/1",
          trackingDescription: "Late",
          blDocs: "BL80",
          shopName: "Shop 2",
        },
      ])
    );
    expect(await screen.findByText("CONT1 updated.")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("counts the days late, keeps the panel open on a refusal, and closes on request", async () => {
    const page = openOtw([row(1, { numberPlate: null, eta: "2020-01-01", transporter: null, borderDate: null })], {
      api: (api) => api.patch(PATCH, respond(409, { message: "Changed elsewhere" })),
    });
    await page.user.click(await openedRow(1));
    const panel = await screen.findByRole("dialog", { name: "CONT1" });
    expect(panel).toHaveTextContent(/Days Delayed-\d+d/);
    expect(panel).toHaveTextContent("Max Offload Date—");
    await page.user.click(within(panel).getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Save failed")).toBeInTheDocument();
    await page.user.click(within(panel).getByRole("button", { name: "Close panel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("still opens with what the list knows when the details cannot be loaded", async () => {
    const page = openOtw([row(1)], {
      api: (api) => api.get("/api/git/containers/:id", respond(404, { message: "Container not found" })),
    });
    await page.user.click(await openedRow(1));
    expect(await screen.findByText("Container not found")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "CONT1" })).toBeInTheDocument();
  });

  it("saves a Supplier Partner container on its own route", async () => {
    const page = openOtw([row(-7)]);
    await page.user.click(await openedRow(-7));
    const panel = await screen.findByRole("dialog", { name: "CONT-7" });
    await page.user.click(within(panel).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(page.sent("PATCH", "/api/git/sp-containers/7/tracking")).toHaveLength(1));
  });
});

describe("who may edit", () => {
  it("lets a viewer read only", async () => {
    const page = openOtw([row(1), row(2, { docReceived: false, daysDelayed: 3, isOverdue: true })], {
      role: "View Only",
    });
    const cells = within(await openedRow(1));
    expect(cells.queryAllByRole("button")).toEqual([]);
    expect(await openedRow(2)).toHaveTextContent("3d");
    await page.user.click(await openedRow(1));
    const panel = await screen.findByRole("dialog", { name: "CONT1" });
    expect(within(panel).getByRole("button", { name: "View Only" })).toBeDisabled();
    expect(within(panel).getByLabelText("Shop Name")).toBeDisabled();
  });

  it("does not let another company's container be changed", async () => {
    const page = openOtw([row(1, { companyId: 8, companyName: "Company Eight" })]);
    await page.user.click(await openedRow(1));
    expect(await screen.findByText(/Switch to that company to edit it/)).toBeInTheDocument();
  });

  it("shows dashes for what is not known", async () => {
    openOtw(
      [
        row(1, {
          supplierName: null,
          supplierCode: null,
          shopName: null,
          eta: null,
          grandTotal: null,
          poFreight: null,
          numberPlate: null,
          trackingLocation: null,
          borderDate: null,
          maxOffloadDate: null,
          transporter: null,
          transportFee: null,
          agent: null,
          dutyFee: null,
          docsSentDate: null,
          trackingDescription: null,
          blDocs: null,
        }),
      ],
      { role: "View Only" }
    );
    expect(within(await openedRow(1)).getAllByText("—")).toHaveLength(17);
  });
});
