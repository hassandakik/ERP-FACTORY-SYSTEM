/** The list of a supplier's proformas: making, naming, choosing the default and deleting them. */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { choose, fill } from "../pageControls";
import { respond } from "../pageHarness";
import { openOne, openProformas, proforma, PROFORMAS, type ProformaPage } from "./proformaPage";

const confirmDelete = async (page: ProformaPage) =>
  page.user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Delete" }));

describe("the proforma list", () => {
  it("names each destination, and narrows to one", async () => {
    const page = await openProformas();
    expect(await screen.findByTestId("row-proforma-20")).toHaveTextContent("PF-20Company One · Mar 2, 2026");
    expect(screen.getByTestId("row-proforma-21")).toHaveTextContent("Kasama Branch");
    const filter = screen.getByRole("combobox", { name: "Destination company" });
    await page.user.click(filter);
    expect((await screen.findAllByRole("option")).map((option) => option.textContent)).toEqual([
      "All destinations",
      "Company One",
      "Kasama Branch",
    ]);
    await page.user.click(screen.getByRole("option", { name: "Kasama Branch" }));
    expect(screen.queryByTestId("row-proforma-20")).toBeNull();
  });

  it("creates one for a destination and opens it", async () => {
    const page = await openProformas((api) => api.post(PROFORMAS, respond(409, { message: "Reference already used" })));
    await page.user.click(screen.getByRole("button", { name: "New Proforma" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Create Proforma" }));
    expect(dialog.getByRole("button", { name: "Create" })).toBeDisabled();
    await fill(dialog.getByRole("textbox", { name: "Reference *" }), "PF-21");
    await fill(dialog.getByRole("textbox", { name: "Notes" }), "Second order");
    await choose(page, dialog.getByRole("combobox", { name: "Destination company" }), "Kasama Branch");
    await page.user.click(dialog.getByRole("button", { name: "Create" }));
    expect((await screen.findAllByText("Reference already used")).length).toBeGreaterThan(0);
    page.api.post(PROFORMAS, respond(201, proforma({ id: 21 })));
    await page.user.click(dialog.getByRole("button", { name: "Create" }));
    expect(await screen.findByText("No lines yet. Add lines manually or import from Excel.")).toBeInTheDocument();
    expect(page.sent("POST", PROFORMAS).at(-1)).toEqual({
      reference: "PF-21",
      notes: "Second order",
      destinationCompanyId: 8,
    });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("renames with Enter, and leaves the name alone on Escape or when emptied", async () => {
    const page = await openProformas((api) => api.patch(`${PROFORMAS}/20`, respond(409, { message: "Name is taken" })));
    const rename = async (text: string) => {
      if (!screen.queryByRole("textbox", { name: "Rename" }))
        await page.user.click(await screen.findByTestId("button-rename-proforma-20"));
      const box = screen.getByRole("textbox", { name: "Rename" });
      await waitFor(() => expect(box).toHaveFocus());
      await page.user.clear(box);
      await page.user.type(box, text);
    };
    await rename("X{Escape}");
    await rename("{Enter}");
    expect(page.writes()).toEqual([]);
    await rename(" PF-A {Enter}");
    expect(await screen.findByText("Name is taken")).toBeInTheDocument();
    page.api.patch(`${PROFORMAS}/20`, proforma({ reference: "PF-A" }));
    await rename("PF-A{Enter}");
    expect(await screen.findByText("Proforma renamed")).toBeInTheDocument();
    expect(page.sent("PATCH", `${PROFORMAS}/20`)).toEqual([{ reference: "PF-A" }, { reference: "PF-A" }]);
  });

  it("chooses the default for a destination", async () => {
    const page = await openProformas((api) =>
      api.patch(`${PROFORMAS}/21/star`, respond(403, { message: "Not allowed" }))
    );
    await page.user.click(await screen.findByTestId("button-star-proforma-21"));
    expect(await screen.findByText("Not allowed")).toBeInTheDocument();
    page.api.patch(`${PROFORMAS}/21/star`, proforma({ id: 21 }));
    page.api.get(PROFORMAS, [proforma({ id: 21, isStarred: true })]);
    await page.user.click(screen.getByTestId("button-star-proforma-21"));
    await waitFor(() => expect(screen.queryByTestId("row-proforma-20")).toBeNull());
    expect(page.sent("PATCH", `${PROFORMAS}/21/star`)).toEqual([{}, {}]);
  });

  it("deletes one after confirmation, keeping another open", async () => {
    const page = await openProformas((api) => api.delete(`${PROFORMAS}/21`, respond(409, { message: "In use" })));
    await openOne(page);
    await page.user.click(screen.getByTestId("button-delete-proforma-21"));
    await page.user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Cancel" }));
    expect(page.writes()).toEqual([]);
    await page.user.click(screen.getByTestId("button-delete-proforma-21"));
    await confirmDelete(page);
    expect(await screen.findByText("In use")).toBeInTheDocument();
    page.api.delete(`${PROFORMAS}/21`, { success: true });
    await page.user.click(screen.getByTestId("button-delete-proforma-21"));
    await confirmDelete(page);
    expect(await screen.findByText("Proforma deleted")).toBeInTheDocument();
    expect(screen.getByText("First order")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-delete-proforma-20"));
    await confirmDelete(page);
    expect(await screen.findByText("Select a proforma from the list or create a new one")).toBeInTheDocument();
  });

  it("can be read again after a failure, and says when there are none", async () => {
    const page = await openProformas((api) => api.get(PROFORMAS, respond(403)));
    const again = await screen.findByRole("button", { name: "Try again" }, { timeout: 8000 });
    page.api.get(PROFORMAS, []);
    await page.user.click(again);
    expect(await screen.findByText("No proformas yet. Create one to get started.")).toBeInTheDocument();
  }, 15000);

  it("opens the proforma named in the address and offers a reader no changes", async () => {
    await openProformas(undefined, { role: "View Only", route: "/suppliers/4/proformas?proformaId=20" });
    expect(await screen.findByText("First order")).toBeInTheDocument();
    for (const name of ["New Proforma", "Add Line", "Import Excel", "Edit", "Delete", "Rename"])
      expect(screen.queryByRole("button", { name })).toBeNull();
  });
});
