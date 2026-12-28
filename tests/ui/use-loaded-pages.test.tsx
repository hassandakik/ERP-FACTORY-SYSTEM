import { useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { useLoadedPages } from "@/hooks/use-loaded-pages";

type Row = { id: number };
type Page = { rows: Row[]; hasMore: boolean };

const read = vi.fn<(scope: string, page: number) => Promise<Page>>();
const rowsOf = (page: Page) => page.rows;
const rowKey = (row: Row) => row.id;
const merge = (_first: Page, rows: Row[], last: Page): Page => ({ ...last, rows });
const rows = (...ids: number[]) => ids.map((id) => ({ id }));

function useList(scope: string) {
  const [page, setPage] = useState(1);
  const list = useLoadedPages({
    page,
    onPageChange: setPage,
    scope,
    rowsOf,
    rowKey,
    merge,
    pageQuery: (requestedPage) => ({
      queryKey: ["list", scope, requestedPage],
      queryFn: () => read(scope, requestedPage),
      retry: false,
      placeholderData: (previous) => previous,
    }),
  });
  return { ...list, page, setPage };
}

let client: QueryClient;
function open() {
  client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(({ scope }) => useList(scope), { wrapper, initialProps: { scope: "a" } });
}
const ids = (list: { data?: Page }) => list.data?.rows.map((row) => row.id);

beforeEach(() => {
  read.mockReset();
  read.mockImplementation(async (_scope, page) => ({ rows: rows(page * 2 - 1, page * 2), hasMore: page < 3 }));
});

it("asks for each page once and keeps the earlier rows on screen", async () => {
  const { result } = open();
  await waitFor(() => expect(ids(result.current)).toEqual([1, 2]));
  expect(read).toHaveBeenCalledTimes(1);

  act(() => result.current.setPage(2));
  expect(ids(result.current)).toEqual([1, 2]);
  await waitFor(() => expect(ids(result.current)).toEqual([1, 2, 3, 4]));
  act(() => result.current.setPage(3));
  await waitFor(() => expect(ids(result.current)).toEqual([1, 2, 3, 4, 5, 6]));

  expect(read.mock.calls).toEqual([
    ["a", 1],
    ["a", 2],
    ["a", 3],
  ]);
  expect(result.current.data?.hasMore).toBe(false);
});

it("treats a response without a list as having no rows", async () => {
  read.mockImplementation(async (_scope, page) =>
    page === 1 ? { rows: rows(1, 2), hasMore: true } : ({ hasMore: false } as Page)
  );
  const { result } = open();
  await waitFor(() => expect(ids(result.current)).toEqual([1, 2]));
  act(() => result.current.setPage(2));
  await waitFor(() => expect(result.current.data?.hasMore).toBe(false));
  expect(ids(result.current)).toEqual([1, 2]);

  read.mockResolvedValue({ hasMore: false } as Page);
  const empty = open();
  await waitFor(() => expect(empty.result.current.data).toEqual({ hasMore: false }));
});

it("asks for page 1 only when the filters change", async () => {
  const { result, rerender } = open();
  await waitFor(() => expect(result.current.data).toBeDefined());
  act(() => result.current.setPage(3));
  await waitFor(() => expect(ids(result.current)).toHaveLength(6));

  read.mockClear();
  rerender({ scope: "b" });
  // The old rows stay up meanwhile, and nothing can be added to them.
  expect(result.current.loadMore.isPending).toBe(true);
  await waitFor(() => expect(result.current.loadMore.isPending).toBe(false));
  expect(ids(result.current)).toEqual([1, 2]);
  expect(read.mock.calls).toEqual([["b", 1]]);
  expect(result.current.page).toBe(1);
});

it("shows a row once when a new record pushed it onto the next page", async () => {
  read.mockImplementation(async (_scope, page) => ({ rows: page === 1 ? rows(1, 2) : rows(2, 3), hasMore: true }));
  const { result } = open();
  await waitFor(() => expect(result.current.data).toBeDefined());
  act(() => result.current.setPage(2));
  await waitFor(() => expect(ids(result.current)).toEqual([1, 2, 3]));
  expect(result.current.lastPage?.rows).toHaveLength(2);
});

it("keeps the loaded rows when a later page fails, and retries that page alone", async () => {
  read.mockImplementation(async (_scope, page) => {
    if (page === 2) throw new Error("offline");
    return { rows: rows(1, 2), hasMore: true };
  });
  const { result } = open();
  await waitFor(() => expect(result.current.data).toBeDefined());
  act(() => result.current.setPage(2));
  await waitFor(() => expect(result.current.loadMore.isError).toBe(true));
  expect(ids(result.current)).toEqual([1, 2]);
  expect(result.current.isError).toBe(false);

  read.mockClear();
  read.mockResolvedValue({ rows: rows(3), hasMore: false });
  act(() => result.current.loadMore.retry());
  await waitFor(() => expect(ids(result.current)).toEqual([1, 2, 3]));
  expect(read.mock.calls).toEqual([["a", 2]]);
});

it("reads the later pages again when a new record pushes rows off page 1", async () => {
  const { result } = open();
  await waitFor(() => expect(ids(result.current)).toEqual([1, 2]));
  act(() => result.current.setPage(2));
  await waitFor(() => expect(ids(result.current)).toEqual([1, 2, 3, 4]));

  // Nothing new: only the page that was asked for is read.
  read.mockClear();
  await act(() => client.refetchQueries({ queryKey: ["list", "a", 1] }));
  expect(read.mock.calls).toEqual([["a", 1]]);

  // Record 9 arrives on top, so record 2 moves to page 2.
  read.mockClear();
  read.mockImplementation(async (_scope, page) => ({ rows: page === 1 ? rows(9, 1) : rows(2, 3), hasMore: true }));
  await act(() => client.refetchQueries({ queryKey: ["list", "a", 1] }));
  await waitFor(() => expect(ids(result.current)).toEqual([9, 1, 2, 3]));
  expect(read.mock.calls).toEqual([
    ["a", 1],
    ["a", 2],
  ]);
});

it("reads a reply without its list as no rows", async () => {
  read.mockResolvedValue({} as Page);
  const { result } = open();
  await waitFor(() => expect(result.current.data).toEqual({}));
  act(() => result.current.setPage(2));
  await waitFor(() => expect(ids(result.current)).toEqual([]));
});
