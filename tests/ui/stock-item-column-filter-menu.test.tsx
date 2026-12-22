import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ColumnFilterMenu } from "../../client/src/components/ui/column-filter-menu";

afterEach(cleanup);
it("opens the accessible menu, chooses blanks/multiple values, debounces search, pages options and sorts", async () => {
  const apply = vi.fn(),
    sort = vi.fn();
  const options = vi.fn(async (search: string, offset: number) => {
    if (search) return { values: ["Summer #1"], nextOffset: null };
    return offset
      ? { values: ["Other"], nextOffset: null }
      : { values: [null, "Winter #1", "Winter #2"], nextOffset: 75 };
  });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <ColumnFilterMenu label="Category" onApply={apply} onSort={sort} loadOptions={options} queryKey={["test"]} />
    </QueryClientProvider>
  );
  const open = () => fireEvent.click(screen.getByRole("button", { name: "Filter Category" }));
  open();
  const picker = await screen.findByRole("dialog", { name: "Category column filter" });
  const menu = within(picker);
  await menu.findByRole("checkbox", { name: "(Blanks)" });
  fireEvent.click(menu.getByRole("button", { name: "Deselect all" }));
  fireEvent.click(menu.getByRole("checkbox", { name: "(Blanks)" }));
  fireEvent.click(menu.getByRole("checkbox", { name: "Winter #2" }));
  fireEvent.click(menu.getByRole("button", { name: "Apply" }));
  expect(apply).toHaveBeenLastCalledWith({ mode: "include", values: [null, "Winter #2"] });
  open();
  fireEvent.click(await screen.findByRole("button", { name: "Load more values" }));
  expect(await screen.findByRole("checkbox", { name: "Other" })).toBeTruthy();
  fireEvent.change(screen.getByRole("textbox", { name: "Search Category values" }), { target: { value: "summer" } });
  expect(await screen.findByRole("checkbox", { name: "Summer #1" })).toBeTruthy();
  expect(options).toHaveBeenCalledWith("summer", 0, expect.any(AbortSignal));
  fireEvent.click(screen.getByRole("button", { name: "Z to A" }));
  expect(sort).toHaveBeenCalledWith("desc");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("shows one heading beside an icon-only filter and announces its state", async () => {
  const sort = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <div>
        Location
        <ColumnFilterMenu
          iconOnly
          label="Location"
          selection={{ mode: "include", values: ["Shop"] }}
          sort="asc"
          onApply={vi.fn()}
          onSort={sort}
          loadOptions={async () => ({ values: ["Shop"], nextOffset: null })}
          queryKey={["location"]}
        />
      </div>
    </QueryClientProvider>
  );
  const button = screen.getByRole("button", { name: "Filter Location (filtered) (sorted ascending)" });
  expect(button.parentElement?.textContent).toBe("Location");
  expect(button.querySelector("svg")).toBeTruthy();
  fireEvent.click(button);
  const dialog = await screen.findByRole("dialog", { name: "Location column filter" });
  await within(dialog).findByRole("checkbox", { name: "Shop" });
  fireEvent.click(within(dialog).getByRole("button", { name: "Z to A" }));
  expect(sort).toHaveBeenCalledWith("desc");
});
