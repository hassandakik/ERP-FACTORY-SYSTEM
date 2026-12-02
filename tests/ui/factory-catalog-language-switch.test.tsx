/**
 * The Factory catalog language switch, exercised: the application language is
 * persisted (storage and the cookie the server reads), announced to listeners,
 * and only active Factory queries are refetched in the new language.
 */
import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const language = vi.hoisted(() => ({ current: "ar" }));
vi.mock("@/contexts/ApplicationLanguageContext", () => ({
  useApplicationLanguage: () => ({ language: language.current, t: (text: string) => text }),
}));

import {
  FACTORY_CATALOG_LANGUAGE_EVENT,
  FactoryCatalogLanguageSwitch,
} from "@/components/FactoryCatalogLanguageSwitch";
import { queryClient } from "@/lib/queryClient";

afterEach(() => {
  cleanup();
  queryClient.clear();
});

describe("Factory catalog language switch", () => {
  it("persists and announces the language, then refetches only Factory queries", async () => {
    queryClient.setQueryData(["/api/factory/bales"], ["bales"]);
    queryClient.setQueryData(["/api/companies"], ["companies"]);
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const events: unknown[] = [];
    const listener = (event: Event) => events.push((event as CustomEvent).detail);
    window.addEventListener(FACTORY_CATALOG_LANGUAGE_EVENT, listener);
    try {
      const { container, rerender } = render(<FactoryCatalogLanguageSwitch />);
      // A compatibility mount only: the visible selector is the application-wide one.
      expect(container).toBeEmptyDOMElement();
      expect(window.localStorage.getItem("factory.catalog.language")).toBe("ar");
      expect(document.cookie).toContain("factory_catalog_language=ar");
      expect(events).toEqual(["ar"]);
      expect(invalidate).toHaveBeenCalledWith(expect.objectContaining({ refetchType: "active" }));
      expect(queryClient.getQueryState(["/api/factory/bales"])?.isInvalidated).toBe(true);
      expect(queryClient.getQueryState(["/api/companies"])?.isInvalidated).toBe(false);

      language.current = "fr";
      rerender(<FactoryCatalogLanguageSwitch />);
      expect(window.localStorage.getItem("factory.catalog.language")).toBe("fr");
      expect(events).toEqual(["ar", "fr"]);
    } finally {
      window.removeEventListener(FACTORY_CATALOG_LANGUAGE_EVENT, listener);
      invalidate.mockRestore();
    }
  });
});
