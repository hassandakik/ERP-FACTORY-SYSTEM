/**
 * Retail inventory is the only dedicated stock workspace. Retail POS remains
 * available through /pos and stock transfers live under Vouchers.
 */
import { resolveAuthenticatedAppRoute } from "@/app/authenticatedAppRouteGuard";
import { RETAIL_NAV_LINKS } from "@/pages/retail/RetailNav";

const route = (currentLocation: string, companyType: string, userRole = "Admin") =>
  resolveAuthenticatedAppRoute({
    currentLocation,
    companyType,
    isAdminOwner: true,
    userRole,
    myAccessLoading: false,
    myAccessError: false,
  }).decision;

describe("Retail navigation", () => {
  it("lists only the Retail inventory workspace", () => {
    expect(RETAIL_NAV_LINKS.map((link) => link.href)).toEqual(["/retail/inventory"]);
  });

  it("opens the ERP Dashboard for Retail instead of Tracking, including saved bookmarks", () => {
    for (const path of ["/", "/retail/dashboard", "/tracking"]) {
      expect(route(path, "retail")).toEqual({ kind: "redirect", to: "/financial-overview" });
    }
    expect(route("/financial-overview", "retail")).toEqual({ kind: "continue" });
    expect(route("/tracking", "erp")).toEqual({ kind: "continue" });
  });

  it("opens Retail directly from other workspace routes", () => {
    for (const path of ["/properties/daybook", "/factory/daybook", "/sp/reports"]) {
      expect(route(path, "retail")).toEqual({ kind: "redirect", to: "/financial-overview" });
    }
  });

  it("avoids redirecting restricted Retail roles back to a forbidden dashboard", () => {
    for (const path of ["/", "/tracking", "/retail/dashboard"]) {
      expect(route(path, "retail", "View Only")).toEqual({ kind: "redirect", to: "/retail/inventory" });
      expect(route(path, "retail", "Create Only")).toEqual({ kind: "redirect", to: "/retail/inventory" });
      expect(route(path, "retail", "POS")).toEqual({ kind: "redirect", to: "/retail/pos" });
    }
  });

  it("redirects old Selling settings bookmarks to Retail Inventory", () => {
    expect(route("/retail/selling", "retail")).toEqual({ kind: "redirect", to: "/retail/inventory" });
  });

  it("redirects retired retail quick-add, stock operations and optional vouchers", () => {
    for (const path of ["/retail/quick-add", "/retail/stock", "/optional-vouchers"]) {
      expect(route(path, "retail")).toEqual({ kind: "redirect", to: "/retail/inventory" });
      expect(route(path, "erp")).toEqual(
        path.startsWith("/retail/") ? { kind: "redirect", to: "/tracking" } : { kind: "continue" }
      );
    }
  });

  it("sends the standard POS entry to the variant-aware Retail POS", () => {
    expect(route("/pos", "retail")).toEqual({ kind: "redirect", to: "/retail/pos" });
  });

  it("redirects legacy Transfer Order links to Retail Vouchers, for Retail only", () => {
    expect(route("/stock-transfer-order", "retail")).toEqual({ kind: "redirect", to: "/vouchers?tab=transfer" });
    expect(route("/stock-transfer-order/12", "retail")).toEqual({ kind: "redirect", to: "/vouchers?tab=transfer" });
    expect(route("/stock-transfer-order", "erp")).toEqual({ kind: "continue" });
  });
});
