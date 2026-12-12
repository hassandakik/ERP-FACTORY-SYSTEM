import { describe, expect, it } from "vitest";
import { findUnnamedIconButtons } from "../scripts/lib/iconButtonNames.mjs";

describe("findUnnamedIconButtons", () => {
  it("flags an icon-only button without a name", () => {
    expect(findUnnamedIconButtons(`const A = () => <Button>\n  <Trash2 className="h-4 w-4" />\n</Button>;\n`)).toEqual([
      1,
    ]);
  });

  it("accepts an icon-only button with an aria-label", () => {
    expect(findUnnamedIconButtons(`const A = () => <Button aria-label="Delete"><Trash2 /></Button>;\n`)).toEqual([]);
  });

  it("treats a keyed translation component as button text", () => {
    const source = `const A = () => (
  <Button variant="outline">
    <RetailMessage k="retail.page.next" />
  </Button>
);
`;
    expect(findUnnamedIconButtons(source)).toEqual([]);
  });
});
