import { useState } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PaginationBar, type LoadMoreState } from "@/components/PaginationBar";

/** Reports whether the end of the list is near, the way a browser would. */
let near: (isNear: boolean) => void = () => undefined;

class FakeObserver {
  constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
    near = (isIntersecting) => act(() => callback([{ isIntersecting }]));
  }
  observe = () => undefined;
  disconnect() {
    near = () => undefined;
  }
}

beforeEach(() => vi.stubGlobal("IntersectionObserver", FakeObserver));
afterEach(() => vi.unstubAllGlobals());

const asked = vi.fn<(page: number) => void>();

function List({ loadMore, totalPages = 9 }: { loadMore?: LoadMoreState; totalPages?: number }) {
  const [page, setPage] = useState(1);
  return (
    <PaginationBar
      page={page}
      pageSize={50}
      total={totalPages * 50}
      totalPages={totalPages}
      loadMore={loadMore}
      noun="bales"
      onPageChange={(next) => {
        asked(next);
        setPage(next);
      }}
    />
  );
}
const scroll = () => act(() => void fireEvent.scroll(document));

beforeEach(() => asked.mockReset());

it("loads nothing while the end of the list is far away", () => {
  render(<List />);
  near(false);
  scroll();
  expect(asked).not.toHaveBeenCalled();
  expect(screen.getByText(/Showing 1–50 of 450 bales/)).toBeInTheDocument();
});

it("stops after two steps until the reader scrolls, then goes on one step at a time", () => {
  render(<List />);
  for (let step = 0; step < 6; step += 1) near(true);
  expect(asked.mock.calls).toEqual([[2], [3]]);
  scroll();
  expect(asked.mock.calls).toEqual([[2], [3], [4]]);
});

it("asks for nothing more while a step is on its way or has failed", () => {
  const retry = vi.fn();
  const { rerender } = render(<List loadMore={{ isPending: true, isError: false, retry }} />);
  near(true);
  expect(screen.getByRole("button", { name: /loading/i })).toBeDisabled();
  rerender(<List loadMore={{ isPending: false, isError: true, retry }} />);
  near(true);
  scroll();
  expect(asked).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(retry).toHaveBeenCalledOnce();
});

it("offers a button for keyboards, and leaves when a short list fits in one step", () => {
  const { rerender, container } = render(<List totalPages={2} />);
  fireEvent.click(screen.getByRole("button", { name: "Load more" }));
  expect(asked).toHaveBeenCalledWith(2);
  expect(screen.queryByRole("button")).toBeNull();
  rerender(<List key="short" totalPages={1} />);
  expect(container).toBeEmptyDOMElement();
});
