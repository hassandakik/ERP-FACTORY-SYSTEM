/**
 * Supplier Partner navigation, exercised instead of read: the section data the
 * sidebar renders, Escape/Back parents, and the route guard's redirects for
 * retired migration URLs. The /sp → /sp/reports landing is covered by
 * tests/ui/route-guards-render.test.tsx and unknown /sp paths by
 * tests/ui/golden-coast-route-integration.test.tsx.
 */
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const setLocation = vi.hoisted(() => vi.fn());
vi.mock("wouter", () => ({ useLocation: () => [window.location.pathname, setLocation] }));
vi.mock("@/hooks/use-escape-back", () => ({ useEscapeBack: () => undefined }));
vi.mock("@/app/useGlobalScrollKeys", () => ({ useGlobalScrollKeys: () => undefined }));
vi.mock("@/lib/erp-navigation-history", () => ({ goBackToPreviousErpLocation: () => false }));

import { useAppNavigation } from "@/app/useAppNavigation";
import { resolveAuthenticatedAppRoute } from "@/app/authenticatedAppRouteGuard";
import {
  SUPPLIER_PARTNER_DAILY_ITEMS,
  SUPPLIER_PARTNER_RECENT_ITEMS,
  SUPPLIER_PARTNER_SECTIONS,
} from "@/lib/supplier-partner-navigation";

function parentOf(path: string) {
  window.history.replaceState({}, "", path);
  setLocation.mockClear();
  const { result } = renderHook(() => useAppNavigation());
  act(() => result.current.handleGoBack());
  return setLocation.mock.calls.at(-1)?.[0];
}

describe("Supplier Partner navigation", () => {
  it("keeps Setup inside one Supplier Partner section with no Overview entry", () => {
    expect(SUPPLIER_PARTNER_SECTIONS.map((section) => section.label)).toEqual(["Supplier Partner"]);
    const items = SUPPLIER_PARTNER_SECTIONS.flatMap((section) => section.items);
    expect(items.map((item) => [item.title, item.url])).toContainEqual(["Setup", "/sp/setup"]);
    expect(items.some((item) => item.url === "/sp")).toBe(false);
    expect(SUPPLIER_PARTNER_RECENT_ITEMS).toEqual(SUPPLIER_PARTNER_DAILY_ITEMS);
  });

  it("goes back from Setup to SP Reports and from the migration pages to Setup", () => {
    expect(parentOf("/sp/setup")).toBe("/sp/reports");
    expect(parentOf("/sp/migration")).toBe("/sp/setup");
    expect(parentOf("/sp/gc-migration")).toBe("/sp/setup");
  });

  it("redirects the retired migration URLs to Setup for a Supplier Partner company", () => {
    for (const currentLocation of ["/sp/migration", "/sp/gc-migration"]) {
      const { decision } = resolveAuthenticatedAppRoute({
        currentLocation,
        companyType: "supplier_partner",
        isAdminOwner: false,
        myAccessLoading: false,
        myAccessError: false,
      });
      expect(decision, currentLocation).toEqual({ kind: "redirect", to: "/sp/setup" });
    }
  });
});
