/**
 * Production Targets daily notes: a note is saved on its own for the day (for
 * every member of a linked team), appears without reloading, can be abandoned,
 * and a refused save keeps the typed text. A finalized day only shows it.
 */
import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { respond } from "../../pageHarness";
import { BULK, DAY, dayRows, mountTargets, pinClock, ready, tableRows, worker } from "./productionTargetsPage";

beforeEach(pinClock);
afterEach(() => vi.useRealTimers());

const noteOf = (name: string) => tableRows().find((row) => row[0] === name)?.[1];
const editNote = (name: string) => screen.getByRole("button", { name: `Edit notes for ${name}` });
const noteBox = (name: string) => screen.getByRole("textbox", { name: `Notes for ${name} on ${DAY}` });

describe("Production Targets — daily notes", () => {
  it("saves only the note of that worker and day, and shows it", async () => {
    const page = mountTargets({ role: "Manager", api: (api) => api.post(BULK, { success: true }) });
    await ready();
    await page.user.click(editNote("Ali"));
    await page.user.type(noteBox("Ali"), "Press repaired");
    await page.user.click(screen.getByRole("button", { name: "Save note" }));

    await waitFor(() => expect(noteOf("Ali")).toBe("Press repaired"));
    expect(page.sent("POST", BULK)).toEqual([
      {
        page: "production",
        periodType: "daily",
        periodStart: DAY,
        periodEnd: DAY,
        notesOnly: true,
        records: [{ personType: "worker", personId: 1, notes: "Press repaired" }],
      },
    ]);
    expect(noteOf("Bea")).toBe("");
  });

  it("saves a linked team's note for every member, with Ctrl+Enter", async () => {
    const page = mountTargets({ api: (api) => api.post(BULK, { success: true }) });
    await ready();
    const edit = screen.getAllByRole("button", { name: /^Edit notes for / }).find((b) => /Cid/.test(b.ariaLabel ?? ""));
    expect(edit).toBeDefined();
    if (edit) await page.user.click(edit);
    await page.user.type(
      screen.getByRole("textbox", { name: /^Notes for .*Cid/ }),
      "Shared{Control>}{Enter}{/Control}"
    );
    await waitFor(() => expect(noteOf("CidDan")).toBe("Shared"));
    expect(page.sent("POST", BULK)).toEqual([
      expect.objectContaining({
        records: [
          { personType: "worker", personId: 3, notes: "Shared" },
          { personType: "worker", personId: 4, notes: "Shared" },
        ],
      }),
    ]);
  });

  it("abandons the note with Escape or Cancel, and sends nothing for an unchanged one", async () => {
    const page = mountTargets({ rowsFor: () => [worker(1, "Ali", { notes: "Kept" })] });
    await ready();
    await page.user.click(editNote("Ali"));
    await page.user.type(noteBox("Ali"), " not{Escape}");
    expect(noteOf("Ali")).toBe("Kept");
    await page.user.click(editNote("Ali"));
    await page.user.type(noteBox("Ali"), " not");
    await page.user.click(screen.getByRole("button", { name: "Cancel note edit" }));
    expect(noteOf("Ali")).toBe("Kept");
    await page.user.click(editNote("Ali"));
    expect(noteBox("Ali")).toHaveValue("Kept");
    await page.user.click(screen.getByRole("button", { name: "Save note" }));
    expect(noteOf("Ali")).toBe("Kept");
    expect(page.sent("POST", BULK)).toEqual([]);
  });

  it("keeps the typed text and says so when the save is refused", async () => {
    const page = mountTargets({ api: (api) => api.post(BULK, respond(500, { message: "No" })) });
    await ready();
    await page.user.click(editNote("Ali"));
    await page.user.type(noteBox("Ali"), "Draft");
    await page.user.click(screen.getByRole("button", { name: "Save note" }));
    expect(await screen.findByText("Not saved · try again")).toBeInTheDocument();
    expect(await screen.findByText("Note not saved")).toBeInTheDocument();
    expect(noteBox("Ali")).toHaveValue("Draft");
  });

  it("only shows the notes of a finalized day", async () => {
    mountTargets({ finalized: true, rowsFor: () => [{ ...dayRows[0], notes: "Closed early" }, dayRows[1]] });
    await ready();
    expect(noteOf("Ali")).toBe("Closed early");
    expect(noteOf("Bea")).toBe("—");
    expect(screen.queryByRole("button", { name: /^Edit notes for / })).toBeNull();
  });
});
