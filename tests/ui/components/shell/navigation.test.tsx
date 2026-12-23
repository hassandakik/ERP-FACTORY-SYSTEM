/** The ERP side menu, the phone page lists, the account menu and the small header helpers. */
import { useState } from "react";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Boxes, Truck } from "lucide-react";
import { AppSidebar } from "@/components/AppSidebar";
import { FactoryLanOriginBadge } from "@/components/FactoryLanOriginBadge";
import { GlobalActiveUsersCounter } from "@/components/GlobalActiveUsersCounter";
import { PropertiesMobileNavSheet } from "@/components/PropertiesMobileNavSheet";
import { ShellMobileNavSheet } from "@/components/shell/ShellMobileNavSheet";
import { SidebarProvider } from "@/components/ui/sidebar";
import { UserMenu } from "@/components/UserMenu";
import { renderPage, respond, type HarnessRole, type RenderPageOptions } from "../../pageHarness";

function Sidebar({ role = "Developer", onLogout = () => undefined }: { role?: string; onLogout?: () => void }) {
  return (
    <SidebarProvider>
      <AppSidebar user={{ username: "omar", role }} onLogout={onLogout} />
    </SidebarProvider>
  );
}

describe("ERP side menu", () => {
  it("lists the pages, opens a section and shows unread chat messages", async () => {
    const page = renderPage(<Sidebar />, {
      role: "Developer",
      api: (api) => {
        api.get("/api/chat/unread-count", { count: 2 });
        api.get("/api/my-erp-pages", { pageKeys: [], fullAccess: true });
      },
    });
    const chat = await screen.findByTestId("link-chat");
    await waitFor(() => expect(chat).toHaveTextContent("2"));
    expect(screen.getByTestId("link-settings")).toHaveAttribute("href", "/settings");
    expect(screen.queryByTestId("link-conflicts")).not.toBeInTheDocument();

    const section = screen.getAllByTestId(/^button-section-/)[0];
    const before = section.getAttribute("aria-expanded");
    await page.user.click(section);
    expect(section.getAttribute("aria-expanded")).not.toBe(before);
  });
});

function PhoneSheet({ onOpenChange }: { onOpenChange: (open: boolean) => void }) {
  const [open, setOpen] = useState(true);
  return (
    <ShellMobileNavSheet
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        setOpen(next);
      }}
      testIdPrefix="factory"
      groups={[
        {
          label: "Production",
          color: "#123456",
          items: [{ title: "Raw stock", url: "/factory/raw-stock", icon: Boxes }],
        },
        { label: "Sales", items: [{ title: "Loadings", url: "/factory/loadings?tab=open", icon: Truck, badge: 3 }] },
        { label: "Empty", items: [] },
      ]}
    />
  );
}

describe("Phone page lists", () => {
  it("finds a page by its name or its group and closes after opening it", async () => {
    const onOpenChange = vi.fn();
    const page = renderPage(<PhoneSheet onOpenChange={onOpenChange} />, { route: "/factory/raw-stock" });
    const list = await screen.findByRole("navigation", { name: "All pages" });
    expect(within(list).getByRole("link", { name: "Raw stock" })).toHaveAttribute("aria-current", "page");
    expect(within(list).queryByText("Empty")).not.toBeInTheDocument();

    const search = screen.getByTestId("factory-mobile-nav-search");
    await page.user.type(search, "sales");
    expect(within(list).queryByRole("link", { name: "Raw stock" })).not.toBeInTheDocument();
    await page.user.clear(search);
    await page.user.type(search, "zzz");
    expect(within(list).queryAllByRole("link")).toEqual([]);
    await page.user.clear(search);
    await page.user.click(within(list).getByRole("link", { name: /Loadings/ }));
    expect(page.path()).toBe("/factory/loadings?tab=open");
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  function properties(role: HarnessRole) {
    return renderPage(
      <PropertiesMobileNavSheet user={{ id: "u1", username: "omar", role }} open onOpenChange={() => undefined} />,
      {
        role,
        company: { companyType: "properties" },
        route: "/properties/agents",
      }
    );
  }

  it("lists the property pages an owner may open and searches them", async () => {
    const page = properties("Company Owner");
    const list = await screen.findByRole("navigation", { name: "All pages" });
    expect(within(list).getByTestId("properties-mobile-nav-link-/properties/agents")).toHaveAttribute(
      "aria-current",
      "page"
    );
    expect(within(list).getByRole("link", { name: "My Settings" })).toBeInTheDocument();
    const all = within(list).getAllByRole("link").length;
    await page.user.type(screen.getByTestId("properties-mobile-nav-search"), "Help");
    expect(within(list).getByRole("link", { name: "Help & Training" })).toBeInTheDocument();
    expect(within(list).getAllByRole("link").length).toBeLessThan(all);
    await page.user.type(screen.getByTestId("properties-mobile-nav-search"), "zzzz");
    expect(within(list).queryAllByRole("link")).toEqual([]);
  });

  it("leaves company settings out for a view-only user", async () => {
    properties("View Only");
    const list = await screen.findByRole("navigation", { name: "All pages" });
    expect(within(list).getByRole("link", { name: "Help & Training" })).toBeInTheDocument();
    expect(within(list).queryByRole("link", { name: "Settings" })).not.toBeInTheDocument();
  });
});

describe("Account menu", () => {
  afterEach(() => delete document.documentElement.dataset.userNotes);

  it("signs out and opens the notes", async () => {
    document.documentElement.dataset.userNotes = "available";
    const onLogout = vi.fn();
    const openNotes = vi.fn();
    window.addEventListener("user-notes:open", openNotes, { once: true });
    const page = renderPage(
      <UserMenu accentColor="#1d4ed8" user={{ username: "omar haddad", role: "Accountant" }} onLogout={onLogout} />,
      { appMode: "factory" }
    );
    const trigger = screen.getByRole("button", { name: /omar haddad/ });
    expect(trigger).toHaveTextContent("OH");
    await page.user.click(trigger);
    await page.user.click(await screen.findByTestId("button-user-menu-notes"));
    expect(openNotes).toHaveBeenCalledTimes(1);
    await page.user.click(trigger);
    await page.user.click(await screen.findByTestId("button-logout"));
    expect(onLogout).toHaveBeenCalledTimes(1);
  });

  it("switches the language", async () => {
    const page = renderPage(<UserMenu accentColor="#1d4ed8" user={{ username: "omar" }} onLogout={() => undefined} />);
    await page.user.click(screen.getByRole("button", { name: /omar/ }));
    await page.user.click(await screen.findByTestId("application-language-fr"));
    await waitFor(() => expect(page.writes().map((write) => write.body)).toEqual([{ preferredLanguage: "fr" }]));
  });
});

describe("Active users", () => {
  function counter(api: RenderPageOptions["api"]) {
    return renderPage(<GlobalActiveUsersCounter viewer="omar" role="Developer" />, { role: "Developer", api });
  }

  it("counts and lists who is signed in", async () => {
    const page = counter((api) =>
      api.get("/api/user-presence", [
        { name: "Sara", companyName: "North Branch" },
        { name: null, companyName: null },
      ])
    );
    await page.user.click(await screen.findByRole("button", { name: "2 active users" }));
    const list = await screen.findByTestId("global-active-users-list");
    expect(within(list).getByRole("row", { name: "Sara North Branch" })).toBeInTheDocument();
    expect(within(list).getByRole("row", { name: "Name not set No company selected" })).toBeInTheDocument();
  });

  it("says when nobody is signed in or the count is unavailable", async () => {
    let broken = false;
    const page = counter((api) =>
      api.get("/api/user-presence", () => (broken ? respond(500, { message: "down" }) : []))
    );
    await page.user.click(await screen.findByRole("button", { name: "0 active users" }));
    expect(await screen.findByText("No active users.")).toBeInTheDocument();
    await page.user.keyboard("{Escape}");
    broken = true;
    await page.user.click(screen.getByTestId("button-global-active-users"));
    expect(await screen.findByText("Active users unavailable.")).toBeInTheDocument();
  });
});

describe("Factory server badge", () => {
  it("names the local server and that it only allows reading", async () => {
    renderPage(<FactoryLanOriginBadge />, {
      api: (api) =>
        api.get("/api/edge/status", {
          mode: "lan",
          siteId: "0123456789abcdef",
          writeMode: "read-only",
          cloudReplication: "not-configured",
        }),
    });
    const badge = await screen.findByTestId("factory-lan-origin-badge");
    expect(badge).toHaveTextContent("01234567");
    expect(badge).not.toHaveTextContent("89abcdef");
    expect(badge).toHaveTextContent(/read.only/i);
  });
});
