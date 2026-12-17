import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { Dialog } from "@/components/ui/dialog";
import * as reads from "@/lib/queryClientGetQueryFn";
import { RetailOnlineOrdersInbox } from "@/pages/retail/RetailOnlineOrdersButton";

it("submits a trimmed order search on Enter and dismisses the inbox on Escape", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const change = vi.fn();
  const read = vi.spyOn(reads, "readApiJson").mockResolvedValue({ orders: [], hasMore: false });
  const view = render(
    <QueryClientProvider client={client}>
      <Dialog open onOpenChange={change}>
        <RetailOnlineOrdersInbox companyId={7} />
      </Dialog>
    </QueryClientProvider>
  );
  try {
    const input = await screen.findByRole("searchbox");
    const filter = screen.getByRole("button", { name: /Status.*pending/i });
    fireEvent.keyDown(filter, { key: "Enter" });
    const menu = await screen.findByRole("menu");
    fireEvent.keyDown(menu, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    expect(change).not.toHaveBeenCalled();
    input.focus();
    fireEvent.change(input, { target: { value: " abc " } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() =>
      expect(read).toHaveBeenCalledWith(
        "/api/retail/online-orders?status=pending&search=abc&page=1",
        expect.objectContaining({ cache: "no-store", signal: expect.anything() })
      )
    );
    expect(change).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: "Escape" });
    expect(change).toHaveBeenCalledWith(false);
  } finally {
    view.unmount();
    client.clear();
    read.mockRestore();
  }
});
