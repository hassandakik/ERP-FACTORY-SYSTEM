/** The personal notes panel: autosave, save on close, reopening, and the draggable launcher. */
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { USER_NOTES_OPEN_EVENT, UserNotesPanel } from "@/components/UserNotesPanel";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

const NOTES = "/api/user/notes";
const notesUi = (
  <main id="main-content">
    <UserNotesPanel />
  </main>
);

/** Behaves like server/routes/userNotesRoutes.ts: a PUT replaces the text the next GET returns. */
function renderNotes(content = "call Amina", options: RenderPageOptions = {}) {
  let saved = { content, updatedAt: content ? "2026-06-14T09:30:00.000Z" : null };
  return renderPage(notesUi, {
    ...options,
    api: (api) => {
      api.get(NOTES, () => saved);
      api.put(NOTES, ({ body }) => (saved = { ...saved, ...(body as { content: string }) }));
      options.api?.(api);
    },
  });
}

const launcher = () => screen.getByTestId("button-open-user-notes");
const openNotes = async (page: ReturnType<typeof renderNotes>) => {
  await page.user.click(launcher());
  return screen.findByTestId("textarea-user-notes");
};

describe("Writing notes", () => {
  it("loads only when opened and saves by itself shortly after typing stops", async () => {
    const page = renderNotes();
    expect(page.api.callsTo("GET", NOTES)).toHaveLength(0);
    const text = await openNotes(page);
    expect(text).toHaveValue("call Amina");
    expect(screen.getByText(/^Saved .+ at .+/)).toBeInTheDocument();
    await page.user.type(text, " today");
    expect(page.writes()).toEqual([]);
    expect(await screen.findByText("Saved", {}, { timeout: 4000 })).toBeInTheDocument();
    expect(page.sent("PUT", NOTES)).toEqual([{ content: "call Amina today" }]);
  });

  it("saves at once from the button, without a second autosave", async () => {
    const page = renderNotes("");
    const text = await openNotes(page);
    await page.user.type(text, "x");
    await page.user.click(screen.getByTestId("button-save-notes"));
    await screen.findByText("Saved");
    await new Promise((resolve) => setTimeout(resolve, 1400));
    expect(page.sent("PUT", NOTES)).toEqual([{ content: "x" }]);
  });

  it("saves unsaved text on closing and shows that text when reopened", async () => {
    const page = renderNotes();
    await page.user.type(await openNotes(page), " now");
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(page.sent("PUT", NOTES)).toEqual([{ content: "call Amina now" }]));
    expect(await openNotes(page)).toHaveValue("call Amina now");
    await page.user.keyboard("{Escape}");
    expect(page.sent("PUT", NOTES)).toHaveLength(1);
  });

  it("says so when notes cannot be saved, and keeps the text to try again", async () => {
    const page = renderNotes("", { api: (api) => api.put(NOTES, respond(500, { message: "Database down" })) });
    await page.user.type(await openNotes(page), "keep me");
    await page.user.click(screen.getByTestId("button-save-notes"));
    expect(await screen.findByText("Save failed")).toBeInTheDocument();
    expect(screen.getByTestId("textarea-user-notes")).toHaveValue("keep me");
    await page.user.click(within(screen.getByTestId("panel-user-notes")).getByRole("button", { name: "Close panel" }));
    await waitFor(() => expect(page.sent("PUT", NOTES)).toEqual([{ content: "keep me" }, { content: "keep me" }]));
  });
});

describe("The launcher", () => {
  it("opens from another screen's request and advertises itself only while mounted", async () => {
    const page = renderNotes();
    expect(document.documentElement.dataset.userNotes).toBe("available");
    act(() => void window.dispatchEvent(new Event(USER_NOTES_OPEN_EVENT)));
    expect(await screen.findByTestId("textarea-user-notes")).toBeInTheDocument();
    page.unmount();
    expect(document.documentElement.dataset.userNotes).toBeUndefined();
  });

  it("can be dragged without opening, stays on screen and remembers where it was put", async () => {
    const page = renderNotes();
    fireEvent.mouseDown(launcher(), { clientX: 100, clientY: 600 });
    fireEvent.mouseMove(document, { clientX: 101, clientY: 601 });
    fireEvent.mouseMove(document, { clientX: 300, clientY: -900 });
    fireEvent.mouseUp(document);
    fireEvent.click(launcher());
    expect(screen.queryByTestId("panel-user-notes")).not.toBeInTheDocument();
    expect(launcher()).toHaveStyle({ left: "220px", top: "0px" });
    expect(localStorage.getItem("user-notes-btn-pos")).toBe('{"x":220,"y":0}');
    page.rerender(<main id="main-content" />);
    page.rerender(notesUi);
    expect(launcher()).toHaveStyle({ left: "220px", top: "0px" });
  });

  it("ignores a damaged saved position", () => {
    const page = renderNotes();
    page.rerender(<main id="main-content" />);
    localStorage.setItem("user-notes-btn-pos", "{nope");
    page.rerender(notesUi);
    expect(launcher()).toHaveStyle({ left: "20px" });
  });
});
