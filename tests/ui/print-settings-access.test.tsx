/** The workstation Print Settings lock: who opens it directly, who needs an approver, and when it re-locks. */
import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PrintSettingsAccess } from "@/components/PrintSettingsAccess";
import { CompanyContext } from "@/contexts/CompanyContext";
import { API } from "@/lib/api/endpoints";
import { renderPage, respond, type RenderedPage } from "./pageHarness";

const AUTHORIZE = API.factory.printSettingsAuthorize.path;

const view = () => (
  <PrintSettingsAccess>{(close) => <button onClick={close}>Close unlocked settings</button>}</PrintSettingsAccess>
);

function open(role: string, authorized: boolean | "refused" = true) {
  return renderPage(view(), {
    role,
    api: (api) =>
      api.post(AUTHORIZE, authorized === "refused" ? respond(401, { message: "Invalid credentials" }) : { authorized }),
  });
}

async function enterApprover(page: RenderedPage) {
  await page.user.type(screen.getByLabelText("Username"), "boss");
  await page.user.type(screen.getByLabelText("Password"), "test-password");
  await page.user.click(screen.getByRole("button", { name: "Authorize" }));
}

describe("workstation print settings lock", () => {
  it.each(["Admin", "Owner", "Developer"])("opens for a verified %s without a password prompt", async (role) => {
    const page = open(role);
    await page.user.click(screen.getByRole("button", { name: "Print Settings" }));

    expect(await screen.findByRole("button", { name: "Close unlocked settings" })).toBeVisible();
    expect(page.sent("POST", AUTHORIZE)).toEqual([{}]);
  });

  it.each(["Normal User", "Manager", "Create Only", "View Only"])(
    "requires an approver and re-locks for %s",
    async (role) => {
      const page = open(role);
      await page.user.click(screen.getByRole("button", { name: "Print Settings" }));
      expect(screen.getByText("Print Settings locked")).toBeVisible();
      expect(screen.queryByText("Close unlocked settings")).not.toBeInTheDocument();
      // Nothing is asked of the server until an approver signs in.
      expect(page.sent("POST", AUTHORIZE)).toEqual([]);

      await enterApprover(page);
      expect(await screen.findByRole("button", { name: "Close unlocked settings" })).toBeVisible();
      expect(page.sent("POST", AUTHORIZE)).toEqual([{ username: "boss", password: "test-password" }]);

      await page.user.click(screen.getByRole("button", { name: "Close unlocked settings" }));
      await page.user.click(screen.getByRole("button", { name: "Print Settings" }));
      expect(screen.getByLabelText("Password")).toHaveValue("");
      expect(screen.queryByText("Close unlocked settings")).not.toBeInTheDocument();
    }
  );

  it("refuses wrong approver credentials, keeps settings closed and forgets the password", async () => {
    const page = open("Normal User", "refused");
    await page.user.click(screen.getByRole("button", { name: "Print Settings" }));

    await enterApprover(page);

    await waitFor(() => expect(page.sent("POST", AUTHORIZE)).toHaveLength(1));
    await waitFor(() => expect(screen.getByLabelText("Password")).toHaveValue(""));
    expect(screen.queryByText("Close unlocked settings")).not.toBeInTheDocument();
  });

  it("asks a privileged user for an approver when the server does not confirm the role", async () => {
    const page = open("Admin", false);
    await page.user.click(screen.getByRole("button", { name: "Print Settings" }));

    expect(await screen.findByText("Print Settings locked")).toBeVisible();
    expect(screen.queryByText("Close unlocked settings")).not.toBeInTheDocument();
  });

  it("discards an approval when the company changes", async () => {
    const page = open("Normal User");
    await page.user.click(screen.getByRole("button", { name: "Print Settings" }));
    await enterApprover(page);
    await screen.findByText("Close unlocked settings");

    const other = { ...page.session.company, id: page.session.company.id + 1 };
    page.rerender(
      <CompanyContext.Provider
        value={{
          selectedCompany: other,
          companies: [other],
          isLoading: false,
          isCheckingCompanySession: false,
          error: null,
          selectCompany: async () => true,
        }}
      >
        {view()}
      </CompanyContext.Provider>
    );

    await waitFor(() => expect(screen.queryByText("Close unlocked settings")).not.toBeInTheDocument());
    await page.user.click(screen.getByRole("button", { name: "Print Settings" }));
    expect(screen.getByText("Print Settings locked")).toBeVisible();
  });
});
