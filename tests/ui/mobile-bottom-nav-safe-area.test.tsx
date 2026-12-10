/**
 * #root pads the bottom safe-area inset on phones (tests/ui/mobile-safe-area.test.ts),
 * so the bottom navigation bars inside it must not pad it a second time.
 */
import React from "react";
import { describe, expect, it, vi } from "vitest";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";

import { ErpMobileBottomNav } from "@/components/ErpMobileBottomNav";
import { PropertiesMobileBottomNav } from "@/components/PropertiesMobileBottomNav";
import { CompanyContext } from "@/contexts/CompanyContext";

import { installFakeApi } from "./fakeApi";
import { renderWithProviders } from "./helpers";

const company = {
  selectedCompany: { id: 7, name: "Safe Area Co", baseCurrency: "USD" },
  companies: [],
  isLoading: false,
  isCheckingCompanySession: false,
  error: null,
  selectCompany: async () => true,
} as unknown as React.ContextType<typeof CompanyContext>;

const user = { id: "u1", username: "rania", role: "Admin" };

function renderNav(nav: React.ReactElement) {
  installFakeApi();
  return renderWithProviders(
    <CompanyContext.Provider value={company}>
      <Router hook={memoryLocation({ path: "/" }).hook}>{nav}</Router>
    </CompanyContext.Provider>
  );
}

describe("phone bottom navigation and the safe area", () => {
  it.each([
    ["ERP", <ErpMobileBottomNav user={user as never} onMore={vi.fn()} />],
    ["Properties", <PropertiesMobileBottomNav user={user as never} onMore={vi.fn()} />],
  ])("the %s bottom bar does not pad the bottom inset again", (_name, element) => {
    const { container } = renderNav(element);
    const nav = container.querySelector("nav");
    expect(nav).not.toBeNull();
    expect(nav!.className).toMatch(/\bshrink-0\b/);
    expect(nav!.className).not.toMatch(/safe-area-inset-bottom/);
    expect(nav!.getAttribute("style") ?? "").not.toMatch(/safe-area-inset/);
  });
});
