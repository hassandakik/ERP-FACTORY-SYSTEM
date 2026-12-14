/**
 * Small label helpers that the print layouts depend on: brand banner
 * detection, priority-text escaping, and the legacy Pressing/Production logo
 * that falls back to the HMD text when a label has no priority colour.
 */
import {
  escapePriorityText,
  formatLabelNum,
  isBrandUrl,
  renderLegacyPriorityLogo,
  resolvePriorityLabelColor,
} from "@/lib/labelHtmlHelpers";

describe("label html helpers", () => {
  it("treats only bundled /labels/ images as brand banners", () => {
    expect(isBrandUrl("/labels/hmd-green.jpg")).toBe(true);
    expect(isBrandUrl("https://cdn.example.test/logo.png")).toBe(false);
  });

  it("escapes markup in priority text and prints missing values as empty", () => {
    expect(escapePriorityText(`<b>"A&B"</b> 'x'`)).toBe("&lt;b&gt;&quot;A&amp;B&quot;&lt;/b&gt; &#39;x&#39;");
    expect(escapePriorityText(null)).toBe("");
    expect(escapePriorityText(7)).toBe("7");
  });

  it("keeps the ordinary HMD logo without a priority colour", () => {
    expect(renderLegacyPriorityLogo({ referenceNumber: "REF-1", priorityColor: null })).toContain(
      "INTERNATIONAL GROUP"
    );
  });

  it("prints the recorded priority colour box instead of the logo", () => {
    const html = renderLegacyPriorityLogo({ referenceNumber: "REF-2", priorityColor: "#ABC" });
    expect(html).toContain('data-priority-color="#aabbcc"');
    expect(html).not.toContain("INTERNATIONAL GROUP");
  });

  it("refuses to print a label with an unrecognised priority colour", () => {
    expect(() => renderLegacyPriorityLogo({ referenceNumber: "REF-3", priorityColor: "chartreuse" })).toThrow(
      "Unrecognized Priority Scan label color for REF-3. Printing cancelled."
    );
    expect(resolvePriorityLabelColor("  ")).toBeNull();
  });

  it("formats label numbers without trailing zeros", () => {
    expect(formatLabelNum("45.500")).toBe("45.5");
    expect(formatLabelNum(12)).toBe("12");
    expect(formatLabelNum("n/a")).toBe("n/a");
  });
});
