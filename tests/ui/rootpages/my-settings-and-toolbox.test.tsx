/** My Settings: changing the password. Accounting Toolbox: links that stay inside the area they were opened from. */
import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import AccountingToolbox from "@/pages/AccountingToolbox";
import MySettings from "@/pages/MySettings";
import { renderPage, respond } from "../pageHarness";
import { fill } from "../pageControls";

describe("changing the password", () => {
  it("checks the form first, then shows the server's refusal, then clears it", async () => {
    const page = renderPage(<MySettings />, { route: "/my-settings" });
    const current = screen.getByLabelText("Current Password");
    const next = screen.getByLabelText("New Password");
    const again = screen.getByLabelText("Confirm New Password");
    const submit = () => page.user.click(screen.getByRole("button", { name: "Change Password" }));

    await submit();
    expect(screen.getByText("Current password is required.")).toBeInTheDocument();
    fill(current, "old-password-1");
    await submit();
    expect(screen.getByText("New password is required.")).toBeInTheDocument();
    fill(next, "a");
    await submit();
    expect(screen.getByText(/^New password must be at least \d+ characters\.$/)).toBeInTheDocument();
    fill(next, "a-much-longer-password-2");
    await submit();
    expect(screen.getByText("New password and confirmation do not match.")).toBeInTheDocument();
    expect(page.api.callsTo("PATCH", "/api/me/password")).toEqual([]);

    page.api.patch("/api/me/password", respond(400, { message: "Current password is wrong" }));
    fill(again, "a-much-longer-password-2");
    await submit();
    expect(await screen.findByText("Current password is wrong")).toBeInTheDocument();
    page.api.patch("/api/me/password", { success: true });
    await submit();
    expect(await screen.findByText("Password changed")).toBeInTheDocument();
    expect(page.sent("PATCH", "/api/me/password").at(-1)).toEqual({
      currentPassword: "old-password-1",
      newPassword: "a-much-longer-password-2",
      confirmPassword: "a-much-longer-password-2",
    });
    await waitFor(() => expect(current).toHaveValue(""));
    expect(next).toHaveValue("");
    expect(again).toHaveValue("");
  });
});

describe("accounting toolbox", () => {
  it.each([
    ["/accounting/toolbox", "/accounting/", ["Inventory & COGS Accounting", "Factory Production Accounting"]],
    ["/factory/accounting/toolbox", "/factory/", ["Factory Production Accounting"]],
    ["/properties/accounting/toolbox", "/properties/", ["Rental Accounting"]],
  ])("opened at %s links to that area's pages", (route, prefix, names) => {
    renderPage(<AccountingToolbox />, { route, role: "Developer" });
    for (const name of [...names, "Open Items", "Financial Statements"])
      expect(screen.getByRole("link", { name: new RegExp(name) })).toHaveAttribute(
        "href",
        expect.stringContaining(prefix)
      );
  });

  it("offers stock checks only where there is stock", () => {
    renderPage(<AccountingToolbox />, { route: "/properties/accounting/toolbox", role: "Developer" });
    expect(screen.queryByRole("link", { name: /COGS|Production/ })).toBeNull();
  });
});
