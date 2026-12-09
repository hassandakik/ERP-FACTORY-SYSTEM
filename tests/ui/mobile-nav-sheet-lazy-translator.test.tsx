import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { translateApprovedInterfaceText } from "@/components/ApplicationInterfaceTranslatorHelpers";
import { useApprovedInterfaceTextTranslator } from "@/hooks/useApprovedInterfaceTextTranslator";

const NAV_SHEETS = [
  "client/src/components/ErpMobileNavSheet.tsx",
  "client/src/components/PropertiesMobileNavSheet.tsx",
];

// The interface translator chunk is ~2.3 MB. The phone "More" sheets only need
// it to search translated page names, so they must not pull it in statically.
describe("mobile nav sheets load the interface translator on demand", () => {
  it.each(NAV_SHEETS)("%s has no static import of the interface translator", (path) => {
    const source = readFileSync(resolve(process.cwd(), path), "utf8");
    expect(source).not.toMatch(/^import[^;]*from\s+"@\/components\/ApplicationInterfaceTranslator(Helpers)?";/m);
  });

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
