import { beforeEach, describe, expect, it, vi } from "vitest";
// Dexie builds its (lazy) queries only when IDBKeyRange exists; jsdom has none.
vi.hoisted(() => vi.stubGlobal("IDBKeyRange", class {}));
import Dexie from "dexie";
import { db, type LocalDraft } from "./db";
import { deleteDraft, getDraftAge, loadDraft, saveDraft } from "./offlineDraft";

const rows: LocalDraft[] = [];

/** The part of the drafts table these functions use, kept in memory (jsdom has no IndexedDB). */
function memoryDrafts() {
  const collection = db.localDrafts.toCollection();
  const filters: Array<(row: LocalDraft) => boolean> = [];
  vi.spyOn(db.WhereClause.prototype, "equals").mockImplementation((value) => {
    filters.length = 0;
    filters.push((row) => row.entityType === value);
    return collection;
  });
  vi.spyOn(collection, "filter").mockImplementation((filter: (row: LocalDraft) => boolean) => {
    filters.push(filter);
    return collection;
  });
  vi.spyOn(collection, "first").mockImplementation(() =>
    Dexie.Promise.resolve(rows.find((row) => filters.every((filter) => filter(row))))
  );
  vi.spyOn(db.localDrafts, "add").mockImplementation((row) => {
    rows.push({ ...row, id: rows.length + 1 });
    return Dexie.Promise.resolve(rows.length);
  });
  vi.spyOn(db.localDrafts, "update").mockImplementation((id, changes) => {
    Object.assign(rows.find((row) => row.id === id) ?? {}, changes);
    return Dexie.Promise.resolve(1);
  });
  return vi.spyOn(db.localDrafts, "delete").mockImplementation((id) => {
    const at = rows.findIndex((row) => row.id === id);
    if (at >= 0) rows.splice(at, 1);
    return Dexie.Promise.resolve();
  });
}

beforeEach(() => {
  rows.length = 0;
  vi.restoreAllMocks();
});

describe("offline drafts", () => {
  it("keeps one draft per company and location, and restores it", async () => {
    memoryDrafts();
    await saveDraft("voucher", "erp", { amount: 5 }, "First", 1, 2);
    await saveDraft("voucher", "erp", { amount: 6 }, "Second", 1, 2);
    await saveDraft("voucher", "erp", { amount: 9 }, "Elsewhere", 1);
    expect(rows).toHaveLength(2);
    expect(await loadDraft("voucher", "erp", 1, 2)).toMatchObject({ id: 1, data: { amount: 6 }, label: "Second" });
    expect(await loadDraft("voucher", "pos", 1, 2)).toBeNull();
    await deleteDraft(1);
    expect(await loadDraft("voucher", "erp", 1, 2)).toBeNull();
  });

  it("carries on when the browser storage fails", async () => {
    const remove = memoryDrafts();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.spyOn(db.localDrafts, "add").mockReturnValue(Dexie.Promise.reject(new Error("full")));
    remove.mockReturnValue(Dexie.Promise.reject(new Error("locked")));
    await expect(saveDraft("voucher", "erp", {}, "x", 1)).resolves.toBeUndefined();
    await expect(deleteDraft(3)).resolves.toBeUndefined();
    rows.push({
      id: 1,
      entityType: "voucher",
      mode: "erp",
      data: "{broken",
      label: "",
      companyId: 1,
      locationId: null,
      createdAt: 0,
      updatedAt: 0,
    });
    expect(await loadDraft("voucher", "erp", 1)).toBeNull();
    warn.mockRestore();
  });

  it("says how old a draft is", () => {
    vi.spyOn(Date, "now").mockReturnValue(1_000_000_000);
    const ago = (seconds: number) => getDraftAge(1_000_000_000 - seconds * 1000);
    expect([ago(5), ago(125), ago(7300), ago(200_000)]).toEqual(["5s ago", "2m ago", "2h ago", "2d ago"]);
  });
});
