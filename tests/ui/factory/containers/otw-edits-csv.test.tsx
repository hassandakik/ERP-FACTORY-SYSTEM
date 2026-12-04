/**
 * On-the-way tracking edits: inline ETA, note and documents PATCHes, copy and
 * edit actions, and the Developer CSV export / ETA import (a real CSV File;
 * only the browser file writer is mocked).
 */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { respond, type RenderedPage } from "../../pageHarness";
import type { ContainerRow } from "./containerFixtures";
import { ARRIVED, CONTAINERS, NO_ETA, OFFLOADED, openOtw, OTW_ROWS, OVERDUE, type OtwOptions } from "./otwFixtures";

const mocks = vi.hoisted(() => ({ downloadBlob: vi.fn() }));
vi.mock("@/lib/downloadBlob", () => ({ downloadBlob: mocks.downloadBlob }));

/** The server keeps accepted PATCHes, so the refetch after a save shows them; container 13 is locked. */
function openEditable(options: OtwOptions = {}): RenderedPage {
  let rows = options.rows ?? OTW_ROWS;
  return openOtw({
    ...options,
    api: (api) => {
      api.get(CONTAINERS, () => rows);
      api.patch(`${CONTAINERS}/:id`, ({ params, body }) => {
        if (params.id === "13") return respond(500, { message: "Container locked" });
        rows = rows.map((row) => (String(row.id) === params.id ? { ...row, ...(body as Partial<ContainerRow>) } : row));
        return { success: true };
      });
      options.api?.(api);
    },
  });
}

function openDeveloper(options: OtwOptions = {}): RenderedPage {
  return openEditable({ user: { role: "Developer" }, ...options });
}

describe("OTW inline edits", () => {
  it("saves a new ETA, clears one, and drops an escaped edit", async () => {
    const page = openEditable();
    await page.user.click(await screen.findByRole("button", { name: "Edit ETA for container 12" }));
    const eta = screen.getByLabelText("ETA");
    expect(eta).toHaveValue("2099-03-01");
    fireEvent.change(eta, { target: { value: "2099-04-15" } });
    fireEvent.keyDown(eta, { key: "Enter" });
    expect(await screen.findByTestId("text-eta-12")).toHaveTextContent("15 Apr 99");

    await page.user.click(screen.getByRole("button", { name: "Edit ETA for container 11" }));
    const cleared = screen.getByLabelText("ETA");
    fireEvent.change(cleared, { target: { value: "" } });
    fireEvent.blur(cleared);
    expect(await screen.findByTestId("text-eta-11")).toHaveTextContent("Set ETA...");

    await page.user.click(screen.getByRole("button", { name: "Edit ETA for container 12" }));
    fireEvent.keyDown(screen.getByLabelText("ETA"), { key: "Escape" });
    expect(page.sent("PATCH", `${CONTAINERS}/12`)).toEqual([{ arrivalDate: "2099-04-15" }]);
    expect(page.sent("PATCH", `${CONTAINERS}/11`)).toEqual([{ arrivalDate: null }]);
  });

  it("reports an ETA the server refuses", async () => {
    const page = openEditable();
    await page.user.click(await screen.findByRole("button", { name: "Edit ETA for container 13" }));
    const eta = screen.getByLabelText("ETA");
    fireEvent.change(eta, { target: { value: "2099-07-01" } });
    fireEvent.keyDown(eta, { key: "Enter" });
    expect(await screen.findByText("Failed to update ETA")).toBeInTheDocument();
    expect(page.sent("PATCH", `${CONTAINERS}/13`)).toEqual([{ arrivalDate: "2099-07-01" }]);
    expect(screen.getByTestId("text-eta-13")).toHaveTextContent("Set ETA...");
  });

  it("saves notes and the documents tick, and reports a failed note", async () => {
    const page = openEditable();
    await page.user.click(await screen.findByRole("button", { name: "Edit note for container 11" }));
    const note = screen.getByRole("textbox", { name: "Notes" });
    expect(note).toHaveValue('Priority "hot"');
    await page.user.clear(note);
    await page.user.type(note, "Customs hold{Enter}");
    expect(await screen.findByRole("button", { name: "Edit note for container 11" })).toHaveTextContent("Customs hold");

    await page.user.click(screen.getByRole("button", { name: "Edit note for container 12" }));
    await page.user.keyboard("{Enter}");
    await page.user.click(screen.getByRole("button", { name: "Edit note for container 12" }));
    await page.user.keyboard("Ignored{Escape}");

    await page.user.click(screen.getByRole("checkbox", { name: "Docs received for TGHU-012" }));
    await waitFor(() => expect(screen.getByRole("checkbox", { name: "Docs received for TGHU-012" })).toBeChecked());
    expect(screen.getByRole("region", { name: "OTW container list" })).toHaveTextContent("Docs 2/3");

    await page.user.click(screen.getByRole("button", { name: "Edit note for container 13" }));
    await page.user.keyboard("Late{Enter}");
    expect(await screen.findByText("Failed to save note")).toBeInTheDocument();
    await page.user.click(screen.getByRole("checkbox", { name: "Docs received for OOLU-013" }));
    expect(await screen.findByText("Failed to update docs")).toBeInTheDocument();

    expect(page.sent("PATCH", `${CONTAINERS}/11`)).toEqual([{ otwNote: "Customs hold" }]);
    expect(page.sent("PATCH", `${CONTAINERS}/12`)).toEqual([{ otwNote: null }, { otwDocsReceived: true }]);
    expect(page.sent("PATCH", `${CONTAINERS}/13`)).toEqual([{ otwNote: "Late" }, { otwDocsReceived: true }]);
  });

  it("copies a container number and opens the editor", async () => {
    const onEdit = vi.fn();
    const page = openEditable({ onEdit });
    await page.user.click(await screen.findByRole("button", { name: "Copy number MSKU-011" }));
    expect(await screen.findByText("Container number copied")).toBeInTheDocument();
    expect(await navigator.clipboard.readText()).toBe("MSKU-011");

    await page.user.click(screen.getByRole("button", { name: "Edit TGHU-012" }));
    expect(onEdit).toHaveBeenCalledWith(expect.objectContaining({ id: 12, containerNumber: "TGHU-012" }));
    expect(page.writes()).toEqual([]);
  });
});

describe("OTW CSV tools", () => {
  it("exports the filtered containers as CSV", async () => {
    const page = openDeveloper();
    await screen.findByTestId("row-otw-container-11");
    await page.user.click(screen.getByTestId("button-otw-filters"));
    await page.user.click(screen.getByTestId("button-export-csv"));

    expect(mocks.downloadBlob).toHaveBeenCalledTimes(1);
    const [blob, name] = mocks.downloadBlob.mock.calls[0] as [Blob, string];
    expect(name).toMatch(/^containers.otw_\d{4}-\d{2}-\d{2}\.csv$/);
    expect(blob.type).toBe("text/csv;charset=utf-8");
    const text = (await blob.text()).replace(/^\uFEFF/, "");
    expect(text.split("\n")).toEqual([
      '"Container #","Supplier","ETA (YYYY-MM-DD)","Status","Cost","Freight","Weight (KG)","Notes"',
      '"OOLU-013","","","PENDING","","","",""',
      '"MSKU-011","Atlas Fibres","2020-01-10","IN_TRANSIT","30000","2500","20000","Priority ""hot"""',
      '"TGHU-012","Beta Brokers","2099-03-01","ARRIVED","8000","","5000",""',
    ]);
  });

  it("imports ETAs from a CSV, skipping unknown, undated and refused lines", async () => {
    const page = openDeveloper();
    await screen.findByTestId("row-otw-container-11");
    await page.user.click(screen.getByTestId("button-otw-filters"));
    const csv = [
      "Supplier,Container #,ETA (YYYY-MM-DD)",
      "Atlas, msku-011 ,2099-05-01",
      'Beta,TGHU-012,"3/15/99"',
      ",OOLU-013,15-Jun-2099",
      ",CMAU-014,2099-01-01",
      ",UNKNOWN-1,2099-01-01",
      ",MSKU-011,not a date",
      "",
    ].join("\r\n");
    const file = new File([csv], "otw-etas.csv", { type: "text/csv" });
    await page.user.upload(screen.getByLabelText("Choose File"), file);

    expect(await screen.findByText("2 ETA(s) updated, 4 skipped.")).toBeInTheDocument();
    expect(page.sent("PATCH", `${CONTAINERS}/11`)).toEqual([{ arrivalDate: "2099-05-01" }]);
    expect(page.sent("PATCH", `${CONTAINERS}/12`)).toEqual([{ arrivalDate: "2099-03-15" }]);
    expect(page.sent("PATCH", `${CONTAINERS}/13`)).toEqual([{ arrivalDate: "2099-06-15" }]);
    expect(page.sent("PATCH", `${CONTAINERS}/14`)).toEqual([]);
  });

  it("reads Excel serial dates and a header-less column order", async () => {
    const page = openDeveloper({ rows: [OVERDUE, ARRIVED] });
    await screen.findByTestId("row-otw-container-11");
    await page.user.click(screen.getByTestId("button-otw-filters"));
    const csv = "No.,Supplier,When\nMSKU-011,Atlas,46273\nTGHU-012,Beta,9-Sep-26\n";
    await page.user.upload(screen.getByLabelText("Choose File"), new File([csv], "etas.csv", { type: "text/csv" }));
    expect(await screen.findByText("2 ETA(s) updated, 0 skipped.")).toBeInTheDocument();
    expect(page.sent("PATCH", `${CONTAINERS}/11`)).toEqual([{ arrivalDate: "2026-09-08" }]);
    expect(page.sent("PATCH", `${CONTAINERS}/12`)).toEqual([{ arrivalDate: "2026-09-09" }]);
  });

  it("lets a read-only Developer export but not import", async () => {
    const page = openDeveloper({ role: "View Only", rows: [NO_ETA, OFFLOADED] });
    await screen.findByTestId("row-otw-container-13");
    await page.user.click(screen.getByTestId("button-otw-filters"));
    expect(screen.getByTestId("button-export-csv")).toBeEnabled();
    expect(screen.queryByTestId("button-import-csv")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Choose File")).not.toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });
});
