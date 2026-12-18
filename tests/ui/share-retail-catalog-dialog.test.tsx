import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CompanyContext, type Company } from "@/contexts/CompanyContext";
import { ShareRetailCatalog } from "@/pages/retail/ShareRetailCatalog";
import { installFakeApi, respond } from "./fakeApi";
import { renderWithProviders } from "./helpers";

/**
 * The shared catalog link is issued through the API pipeline for the selected
 * company only: the request names that company in X-Share-Catalog, and a token
 * for any other company is never shown.
 */

function companyAs(role: string) {
  return {
    selectedCompany: { id: 4, name: "Online Retail", companyType: "retail", role } as Company,
    companies: [],
    isLoading: false,
    isCheckingCompanySession: false,
    error: null,
    selectCompany: async () => true,
  };
}

function renderShare(role = "Owner") {
  return renderWithProviders(
    <CompanyContext.Provider value={companyAs(role)}>
      <ShareRetailCatalog companyId={4} />
    </CompanyContext.Provider>
  );
}

describe("ShareRetailCatalog", () => {
  it("asks for the selected company's link and shows it read-only with copy and preview", async () => {
    const api = installFakeApi();
    api.get("/api/retail/products", { token: "4.abc" });
    renderShare();

    fireEvent.click(screen.getByRole("button", { name: /Share catalog/ }));
    const field = await screen.findByLabelText("Catalog link");
    const link = `${window.location.origin}/catalog/index.html#4.abc`;
    expect(field).toHaveValue(link);
    expect(field).toHaveAttribute("readonly");
    expect(screen.getByRole("link", { name: "Preview" })).toHaveAttribute("href", link);

    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
    expect(await screen.findByText("Link copied")).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith(link);

    const [request] = api.callsTo("GET", "/api/retail/products");
    expect(request.query.get("shareCatalog")).toBe("1");
    expect(request.headers.get("X-Share-Catalog")).toBe("4");
  });

  it("refuses a token for another company and reports a failed request", async () => {
    const api = installFakeApi();
    api.get("/api/retail/products", { token: "5.abc" });
    renderShare();
    fireEvent.click(screen.getByRole("button", { name: /Share catalog/ }));
    expect(await screen.findByText(/Could not create the link/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Catalog link")).not.toBeInTheDocument();

    api.get("/api/retail/products", respond(403, { message: "Forbidden" }));
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await waitFor(() => expect(screen.queryByText(/Could not create the link/)).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /Share catalog/ }));
    expect(await screen.findByText(/Could not create the link/)).toBeInTheDocument();
  });

  it("is not offered to roles below Admin", () => {
    installFakeApi();
    renderShare("Manager");
    expect(screen.queryByRole("button", { name: /Share catalog/ })).not.toBeInTheDocument();
  });
});
