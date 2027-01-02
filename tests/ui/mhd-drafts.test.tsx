import { MhdSales } from "@/pages/location-inventory/mhd/MhdSales";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import {
  checkpoint,
  commitDraft,
  draftScope,
  draftTotals,
  listDrafts,
  newDraft,
  setQuantity,
} from "@/pages/location-inventory/mhd/mhdDraftStorage";
import { DraftCell, MhdDraftEditor } from "@/pages/location-inventory/mhd/MhdDraftEditor";

const scope = draftScope("user", 4);
const row = { stockItemId: 4, stockItemName: "Joggers 40KG", stockItemCode: "A1" };
afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});
it("counts the same item once, flags unknown weights and rejects fractional quantities", () => {
  const draft = setQuantity(setQuantity(newDraft(), row, 10), row, 5);
  expect(draftTotals(setQuantity(draft, { ...row, stockItemId: 9, stockItemName: "Shirts" }, 3))).toEqual({
    items: 2,
    bales: 8,
    kg: 200,
    unknown: 3,
  });
  expect(draftTotals(setQuantity(draft, row, 0)).items).toBe(0);
  expect(() => setQuantity(draft, row, 1.5)).toThrow();
});
it("isolates drafts and preserves stale writes in a separate copy", async () => {
  const { saved } = await commitDraft(scope, "one", setQuantity(newDraft(), row, 1));
  await commitDraft(scope, "one", setQuantity(saved, row, 2));
  const result = await commitDraft(scope, "two", setQuantity(saved, row, 3));
  expect(result.conflict).toBe(true);
  expect(
    listDrafts(scope)
      .map((d) => d.lines[4].qty)
      .sort()
  ).toEqual([2, 3]);
  expect(listDrafts(draftScope("other", 4))).toEqual([]);
  expect(listDrafts(draftScope("user", 5))).toEqual([]);
});
it("recovers a checkpoint after closing before the timer and consumes it on save", async () => {
  checkpoint(scope, "old", setQuantity(newDraft(), row, 9));
  const restored = listDrafts(scope)[0];
  expect(restored.lines[4].qty).toBe(9);
  await commitDraft(scope, "new", restored);
  expect(listDrafts(scope)).toHaveLength(1);
});
it("advances on Enter and saves after five seconds without moving focus", async () => {
  vi.useFakeTimers();
  render(
    <MhdDraftEditor scope={scope}>
      <table>
        <tbody>
          <tr>
            <DraftCell row={row} />
            <DraftCell row={{ ...row, stockItemId: 8, stockItemName: "Shirts" }} />
          </tr>
        </tbody>
      </table>
    </MhdDraftEditor>
  );
  const [first, second] = screen.getAllByLabelText(/Proforma quantity/);
  fireEvent.change(first, { target: { value: "11" } });
  fireEvent.keyDown(first, { key: "Enter" });
  expect(document.activeElement).toBe(second);
  fireEvent.keyDown(second, { key: "ArrowDown" });
  expect(document.activeElement).toBe(second);
  fireEvent.keyDown(second, { key: "ArrowUp" });
  fireEvent.keyDown(first, { key: "ArrowUp" });
  expect(document.activeElement).toBe(first);
  fireEvent.keyDown(first, { key: "ArrowDown" });
  expect(document.activeElement).toBe(second);
  await act(async () => vi.advanceTimersByTimeAsync(4999));
  expect(screen.getByText("Unsaved")).toBeTruthy();
  await act(async () => vi.advanceTimersByTimeAsync(1));
  expect(screen.getByText("Saved on this browser")).toBeTruthy();
  expect(document.activeElement).toBe(second);
  expect(listDrafts(scope)[0].lines[4].qty).toBe(11);
});
it("keeps valid drafts available when another browser entry is damaged", async () => {
  localStorage.setItem(scope + "damaged", "{");
  await commitDraft(scope, "one", setQuantity(newDraft(), row, 10));
  expect(listDrafts(scope).map((d) => d.lines[4].qty)).toEqual([10]);
  expect(localStorage.getItem(scope + "damaged")).toBe("{");
});

it("starts blank, opens a saved draft and requires confirmation to delete it", async () => {
  await commitDraft(scope, "one", { ...setQuantity(newDraft(), row, 5), name: "Winter" });
  render(
    <MhdDraftEditor scope={scope}>
      <table>
        <tbody>
          <tr>
            <DraftCell row={row} />
          </tr>
        </tbody>
      </table>
    </MhdDraftEditor>
  );
  const qty = screen.getByLabelText(/Proforma quantity/) as HTMLInputElement;
  expect(qty.value).toBe("");
  const menu = () => fireEvent.click(screen.getByText(/Open draft/));
  menu();
  fireEvent.click(screen.getByText(/Winter/));
  expect(qty.value).toBe("5");
  menu();
  fireEvent.click(screen.getByLabelText(/Delete proforma/));
  expect(listDrafts(scope)).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: /^delete$/i }));
  await vi.waitFor(() => expect(qty.value).toBe(""));
  expect(listDrafts(scope)).toHaveLength(0);
});

it("restores the user position, follows quantity focus and resets", () => {
  localStorage.setItem("mhd-sales-position:user", JSON.stringify({ x: 110, y: 120 }));
  render(
    <MhdSales.Provider
      value={{ companies: [], start: null, end: "", label: "", data: { sourceCompanyId: 4, items: {} } }}
    >
      <MhdDraftEditor scope={scope}>
        <table>
          <tbody>
            <tr>
              <DraftCell row={row} />
              <DraftCell row={{ ...row, stockItemId: 8, stockItemName: "Shirts" }} />
            </tr>
          </tbody>
        </table>
      </MhdDraftEditor>
    </MhdSales.Provider>
  );
  const [a, b] = screen.getAllByLabelText(/Proforma quantity/);
  act(() => a.focus());
  expect(screen.getByRole("dialog").style.left).toBe("110px");
  const grip = screen.getByTitle("Drag to move");
  fireEvent.pointerDown(grip, { pointerId: 1, button: 0, clientX: 130, clientY: 125 });
  fireEvent.pointerMove(grip, { pointerId: 1, clientX: 230, clientY: 225 });
  fireEvent.pointerUp(grip, { pointerId: 1, clientX: 230, clientY: 225 });
  expect(document.activeElement).toBe(a);
  fireEvent.keyDown(a, { key: "ArrowDown" });
  expect(screen.getByRole("dialog").textContent).toContain("Shirts");
  expect(screen.getByRole("dialog").style.top).toBe("220px");
  fireEvent.click(screen.getByLabelText("Reset position"));
  expect(localStorage.getItem("mhd-sales-position:user")).toBeNull();
  expect(document.activeElement).toBe(b);
});
