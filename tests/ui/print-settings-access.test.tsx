import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PrintSettingsAccess } from "@/components/PrintSettingsAccess";

const mocks = vi.hoisted(() => ({ api: vi.fn(), company: { id: 1, role: "Normal User" }, toast: vi.fn() }));
vi.mock("@/contexts/CompanyContext", () => ({ useOptionalCompany: () => ({ selectedCompany: mocks.company }) }));
vi.mock("@/lib/queryClient", () => ({ apiRequest: mocks.api }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: mocks.toast }) }));

const view = () => (
  <PrintSettingsAccess>{(close) => <button onClick={close}>Close unlocked settings</button>}</PrintSettingsAccess>
);
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const credentials = () => {
  fireEvent.change(screen.getByLabelText("Username"), { target: { value: "boss" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "test-password" } });
  click("Authorize");
};

beforeEach(() => {
  mocks.api.mockReset();
  mocks.company = { id: 1, role: "Normal User" };
});

describe("workstation print settings lock", () => {
  it.each(["Admin", "Owner", "Developer"])("opens for a verified %s without a password prompt", async (role) => {
    mocks.company.role = role;
    mocks.api.mockResolvedValue({ json: async () => ({ authorized: true }) });
    render(view());
    click("Print Settings");
    expect(await screen.findByRole("button", { name: "Close unlocked settings" })).toBeVisible();
    expect(mocks.api).toHaveBeenCalledWith("POST", "/api/factory/print-settings-authorize", {});
  });
  it.each(["Normal User", "Manager", "Create Only", "View Only"])(
    "requires credentials and re-locks for %s",
    async (role) => {
      mocks.company.role = role;
      mocks.api.mockResolvedValue({ json: async () => ({ authorized: true }) });
      render(view());
      click("Print Settings");
      expect(screen.getByText("Print Settings locked")).toBeVisible();
      expect(screen.queryByText("Close unlocked settings")).not.toBeInTheDocument();
      credentials();
      expect(await screen.findByRole("button", { name: "Close unlocked settings" })).toBeVisible();
      click("Close unlocked settings");
      click("Print Settings");
      expect(screen.getByLabelText("Password")).toHaveValue("");
      expect(screen.queryByText("Close unlocked settings")).not.toBeInTheDocument();
    }
  );
  it("rejects invalid credentials and does not open settings", async () => {
    mocks.api.mockRejectedValue(new Error("Invalid credentials"));
    render(view());
    click("Print Settings");
    credentials();
    expect(await screen.findByText("Invalid credentials")).toBeVisible();
    expect(screen.queryByText("Close unlocked settings")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toHaveValue("");
  });
  it("discards approval when switching companies", async () => {
    mocks.api.mockResolvedValue({ json: async () => ({ authorized: true }) });
    const { rerender } = render(view());
    click("Print Settings");
    credentials();
    await screen.findByText("Close unlocked settings");
    mocks.company = { id: 2, role: "Normal User" };
    rerender(view());
    await waitFor(() => expect(screen.queryByText("Close unlocked settings")).not.toBeInTheDocument());
    click("Print Settings");
    expect(screen.getByText("Print Settings locked")).toBeVisible();
  });
});
