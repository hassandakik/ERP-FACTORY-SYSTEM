import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { translateApprovedInterfaceText } from "@/components/ApplicationInterfaceTranslatorHelpers";
import { useApprovedInterfaceTextTranslator } from "@/hooks/useApprovedInterfaceTextTranslator";

// The eager-import check for the nav sheets is in mobile-nav-sheet-eager-graph.test.ts.
describe("approved interface text translator hook", () => {
  it("returns no translation in English", () => {
    const { result } = renderHook(() => useApprovedInterfaceTextTranslator("en"));
    expect(result.current("Settings")).toBeNull();
  });

  it("translates page names once the catalog loads for a non-English language", async () => {
    const expected = translateApprovedInterfaceText("Settings", "fr");
    expect(expected).toBeTruthy();
    const { result } = renderHook(() => useApprovedInterfaceTextTranslator("fr"));
    await waitFor(() => expect(result.current("Settings")).toBe(expected));
  });
});
