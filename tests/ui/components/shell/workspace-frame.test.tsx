/** The frame around every screen: company switcher, sidebar pins, date jump, sync badges and loading shapes. */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { Home, Package } from "lucide-react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { CompanySelector } from "@/components/CompanySelector";
import { DateJumpDialogView } from "@/components/DateJumpDialog";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { InlineOrderButtons, inlineDrag, type InlineOrderActions } from "@/components/accounts/InlineOrderButtons";
import { ModuleFooter, PinnedNavList, usePinnedOrder, type NavItem } from "@/components/sidebar/sidebarPrimitives";
import { MoveButtons, moveItem } from "@/components/ui/move-buttons";
import { SidebarProvider } from "@/components/ui/sidebar";
import { CompanyContext, type Company } from "@/contexts/CompanyContext";
import { renderPage } from "../../pageHarness";

const PINS: NavItem[] = [
  { title: "Home", url: "/home", icon: Home },
  { title: "Stock", url: "/stock", icon: Package },
];
beforeEach(() => localStorage.clear());

describe("Pinned links", () => {
  function Pins({ hide }: { hide?: boolean }) {
    const { items, reorder } = usePinnedOrder("pins", PINS);
    return (
      <PinnedNavList
        items={items}
        color="#123456"
        onReorder={reorder}
        isVisible={hide ? () => false : undefined}
        testIdFor={(item) => `pin-${item.url.slice(1)}`}
        trailingFor={(item) => (item.url === "/stock" ? <em>3 new</em> : null)}
      />
    );
  }
  const names = () => screen.getAllByRole("link").map((link) => link.textContent);

  it("remembers the order a link was dragged to", () => {
    renderPage(<Pins />, { route: "/stock" });
    expect(names()).toEqual(["Home", "Stock3 new"]);
    const [homeGrip] = screen.getAllByTitle("Drag to reorder");
    fireEvent.dragStart(homeGrip);
    fireEvent.dragOver(screen.getByTestId("pin-stock"));
    fireEvent.drop(screen.getByTestId("pin-stock"));
    expect(names()).toEqual(["Stock3 new", "Home"]);
    expect(JSON.parse(localStorage.getItem("pins") ?? "[]")).toEqual(["/stock", "/home"]);
    fireEvent.drop(screen.getByTestId("pin-home"));
    expect(names()).toEqual(["Stock3 new", "Home"]);
  });

  it("shows nothing when none of the pins may be opened", () => {
    renderPage(<Pins hide />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});

describe("Sidebar footer", () => {
  it("names the user and logs out once however often it is pressed", async () => {
    let finish = () => undefined as void;
    const onLogout = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const page = renderPage(
      <SidebarProvider>
        <ModuleFooter user={{ username: "ada", role: "Accountant" }} accent="#123456" onLogout={onLogout} />
      </SidebarProvider>
    );
    expect(screen.getByText("Accountant")).toBeInTheDocument();
    const logout = screen.getByTestId("button-sidebar-logout");
    await page.user.click(logout);
    expect(logout).toBeDisabled();
    await page.user.click(logout);
    expect(onLogout).toHaveBeenCalledOnce();
    finish();
    await waitFor(() => expect(logout).toBeEnabled());
  });
});

describe("Company switcher", () => {
  const company = (id: number, name: string, companyType: Company["companyType"]): Company => ({
    id,
    code: `C${id}`,
    name,
    active: true,
    role: "Admin",
    companyType,
  });
  const companies = [company(1, "Harbour Trading", "erp"), company(2, "Bale Works", "factory")];
  type Value = NonNullable<React.ContextType<typeof CompanyContext>>;

  function renderSwitcher(over: Partial<Value> = {}) {
    const selectCompany = vi.fn(async () => true);
    const value: Value = {
      selectedCompany: companies[0],
      companies,
      isLoading: false,
      isCheckingCompanySession: false,
      error: null,
      selectCompany,
      ...over,
    };
    const page = renderPage(
      <CompanyContext.Provider value={value}>
        <CompanySelector showMobileName />
      </CompanyContext.Provider>
    );
    return { page, selectCompany };
  }

  it("finds a company by typing and switches to it", async () => {
    const { page, selectCompany } = renderSwitcher();
    await page.user.click(screen.getByTestId("button-company-selector"));
    const search = await screen.findByRole("searchbox", { name: "Search workspaces" });
    await waitFor(() => expect(search).toHaveFocus());
    await page.user.type(search, "zzz");
    expect(screen.getByText("No matching workspaces")).toBeInTheDocument();
    await page.user.clear(search);
    await page.user.type(search, "bale{ArrowDown}");
    expect(screen.getByTestId("company-option-2")).toHaveFocus();
    await page.user.keyboard("{ArrowUp}");
    expect(search).toHaveFocus();
    await page.user.keyboard("{Enter}{Enter}");
    expect(await screen.findByText("Switched to Bale Works")).toBeInTheDocument();
    expect(selectCompany).toHaveBeenCalledExactlyOnceWith(companies[1], undefined);
  });

  it.each([
    ["The server did not accept the workspace change. Your current company was kept.", async () => false],
    ["Session expired", async () => Promise.reject(new Error("Session expired"))],
  ])("says why a switch failed: %s", async (reason, selectCompany) => {
    const { page } = renderSwitcher({ selectCompany });
    await page.user.click(screen.getByTestId("button-company-selector"));
    await page.user.click(await screen.findByTestId("company-option-2"));
    expect(await screen.findByText("Failed to switch company")).toBeInTheDocument();
    expect(screen.getByText(reason)).toBeInTheDocument();
  });

  it("does nothing when the open company is picked again", async () => {
    const { page, selectCompany } = renderSwitcher();
    await page.user.click(screen.getByTestId("button-company-selector"));
    await page.user.click(await screen.findByTestId("company-option-1"));
    expect(selectCompany).not.toHaveBeenCalled();
  });

  it("is a plain label for a single company, and disabled while loading or unavailable", () => {
    const single = renderSwitcher({ companies: [companies[0]] });
    expect(screen.getByTestId("button-company-selector")).toBeDisabled();
    expect(screen.getByTestId("button-company-selector")).toHaveTextContent("Harbour Trading");
    single.page.unmount();
    const loading = renderSwitcher({ isLoading: true });
    expect(screen.getByText("Loading…")).toBeInTheDocument();
    loading.page.unmount();
    renderSwitcher({ error: new Error("offline") });
    expect(screen.getByRole("button", { name: "Company data unavailable" })).toBeDisabled();
  });
});

describe("Go to date", () => {
  function Jump({ onDate, canConfirm }: { onDate: (date: string) => void; canConfirm?: (date: string) => boolean }) {
    const [open, setOpen] = useState(true);
    return <DateJumpDialogView open={open} onOpenChange={setOpen} onConfirm={onDate} canConfirm={canConfirm} />;
  }

  it.each([
    ["06052026", "2026-05-06"],
    ["6/5/2026", "2026-05-06"],
    ["2026-06-05", "2026-06-05"],
  ])("reads %s in the user's day-first order and closes", async (typed, date) => {
    const onDate = vi.fn();
    const page = renderPage(<Jump onDate={onDate} />);
    await page.user.type(await screen.findByLabelText("Date to jump to"), `${typed}{Enter}`);
    expect(onDate).toHaveBeenCalledExactlyOnceWith(date);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("explains a date it cannot use, and Cancel closes without jumping", async () => {
    const onDate = vi.fn();
    const page = renderPage(<Jump onDate={onDate} canConfirm={(date) => date < "2026-07-01"} />);
    const input = await screen.findByLabelText("Date to jump to");
    expect(screen.getByText("Type a date and press Enter")).toBeInTheDocument();
    await page.user.type(input, "tomorrow{Enter}");
    expect(screen.getByText(/Unrecognised date/)).toBeInTheDocument();
    await page.user.clear(input);
    await page.user.type(input, "01/08/2026{Enter}");
    expect(screen.getByText("Date is outside the permitted range")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Go" })).toBeDisabled();
    await page.user.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(onDate).not.toHaveBeenCalled();
  });
});

describe("Reordering controls", () => {
  const actions = (over: Partial<InlineOrderActions> = {}): InlineOrderActions => ({
    canArrange: true,
    arranging: true,
    isSaving: false,
    swap: vi.fn(),
    move: vi.fn(),
    ...over,
  });

  it("swaps an account with its neighbour and stops at the ends", async () => {
    const order = actions();
    const page = renderPage(
      <>
        <InlineOrderButtons label="Rent" nodeKey="a" siblingKeys={["a", "b"]} actions={order} />
        <InlineOrderButtons label="Fuel" nodeKey="b" siblingKeys={["a", "b"]} actions={order} />
        <InlineOrderButtons label="Stray" nodeKey="z" siblingKeys={["a", "b"]} actions={order} />
        <InlineOrderButtons label="Locked" nodeKey="a" siblingKeys={["a"]} actions={actions({ canArrange: false })} />
      </>
    );
    expect(screen.getByRole("button", { name: "Move Rent up" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Move Fuel down" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: /Stray|Locked/ })).not.toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Move Rent down" }));
    await page.user.click(screen.getByRole("button", { name: "Move Fuel up" }));
    expect(order.swap).toHaveBeenNthCalledWith(1, "a", "b");
    expect(order.swap).toHaveBeenNthCalledWith(2, "b", "a");
  });

  it("moves a dragged account onto another, but not onto itself or when locked", () => {
    const store = new Map<string, string>();
    const dataTransfer = {
      setData: (type: string, value: string) => store.set(type, value),
      getData: (type: string) => store.get(type) ?? "",
      effectAllowed: "",
    };
    const order = actions();
    const locked = actions({ arranging: false });
    renderPage(
      <ul>
        <li {...inlineDrag("a", order)}>Rent</li>
        <li {...inlineDrag("b", order)}>Fuel</li>
        <li {...inlineDrag("c", locked)}>Locked</li>
      </ul>
    );
    fireEvent.dragStart(screen.getByText("Rent"), { dataTransfer });
    expect(fireEvent.dragOver(screen.getByText("Fuel"), { dataTransfer })).toBe(false);
    fireEvent.drop(screen.getByText("Rent"), { dataTransfer });
    fireEvent.drop(screen.getByText("Locked"), { dataTransfer });
    expect(order.move).not.toHaveBeenCalled();
    fireEvent.drop(screen.getByText("Fuel"), { dataTransfer });
    expect(order.move).toHaveBeenCalledExactlyOnceWith("a", "b");
    expect(locked.move).not.toHaveBeenCalled();
  });

  it("moves an item without disturbing the row it sits in", async () => {
    const onRow = vi.fn();
    const onMoveDown = vi.fn();
    const page = renderPage(
      <div onClick={onRow}>
        <MoveButtons label="Column A" always onMoveDown={onMoveDown} />
      </div>
    );
    const group = within(page.container);
    expect(group.getByRole("button", { name: "Move Column A up" })).toBeDisabled();
    await page.user.click(group.getByRole("button", { name: "Move Column A down" }));
    expect(onMoveDown).toHaveBeenCalledOnce();
    expect(onRow).not.toHaveBeenCalled();
    expect(moveItem(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
    expect(moveItem(["a", "b"], 0, 5)).toEqual(["a", "b"]);
  });
});

describe("Loading placeholders", () => {
  it.each(["page", "card", "table", "list", "kpi-grid", "form"] as const)("announces a loading %s", (variant) => {
    renderPage(<LoadingSkeleton variant={variant} rows={2} label="Loading invoices" />);
    expect(screen.getByRole("status", { name: "Loading invoices" })).toHaveAttribute("aria-busy", "true");
  });
});
