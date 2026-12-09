/**
 * RTL codemod (system audit 2026-12-09 item 3.3): physical Tailwind utilities
 * become logical ones, deliberate physical strings are kept, and direction
 * icons are mirrored in RTL unless they rotate or are already mirrored.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
// @ts-expect-error -- plain .mjs script helpers without type declarations
import { convertClassList } from "../scripts/codemods/lib/rtlUtilities.mjs";
// @ts-expect-error -- plain .mjs script helpers without type declarations
import { countPhysicalUtilities } from "../scripts/codemods/lib/rtlSourceScan.mjs";

describe("convertClassList", () => {
  it.each([
    ["mr-2 h-4 w-4", "me-2 h-4 w-4"],
    ["absolute left-3 top-1/2 -translate-y-1/2 pl-9", "absolute start-3 top-1/2 -translate-y-1/2 ps-9"],
    ["md:hover:!ml-auto text-right -mr-1", "md:hover:!ms-auto text-end -me-1"],
    [
      "border-l-4 border-l-primary rounded-r-md rounded-tl-lg",
      "border-s-4 border-s-primary rounded-e-md rounded-ss-lg",
    ],
    ["sm:right-0 float-left", "sm:end-0 float-start"],
  ])("%s -> %s", (input, output) => {
    expect(convertClassList(input).value).toBe(output);
  });

  it.each([
    "fixed left-1/2 -translate-x-1/2", // centring: a logical inset would move it the wrong way
    "ml-2 rtl:mr-2 rtl:ml-0", // already tuned for RTL by hand
    "left-panel border-lime-500 rounded-lg", // custom class and look-alikes
    "Move it left-0 please", // prose
  ])("leaves %s alone", (input) => {
    expect(convertClassList(input).changed).toBe(0);
  });
});

const FIXTURE = `import { ArrowLeft, ChevronRight, ChevronLeft as Back } from "lucide-react";
import { cn } from "@/lib/utils";

export function Row({ open, size }: { open: boolean; size: string }) {
  return (
    <div className="flex ml-2 text-right">
      <span className={\`pl-4 ml-\${size} \${open ? "mr-1" : ""}\`} data-testid="ml-2" />
      <ArrowLeft className="h-4 w-4 mr-2" />
      <Back />
      <ChevronRight className={cn("h-4 w-4", open && "rotate-90")} />
      <ChevronRight className={cn("h-4 w-4", open && "opacity-50")} />
    </div>
  );
}
`;

describe("rtl-logical-utilities codemod", () => {
  it("rewrites a component and mirrors its direction icons", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rtl-codemod-"));
    const file = path.join(dir, "Row.tsx");
    fs.writeFileSync(file, FIXTURE);
    const result = spawnSync(process.execPath, [path.join("scripts", "codemods", "rtl-logical-utilities.mjs"), file], {
      encoding: "utf8",
    });
    expect(result.status, result.stderr).toBe(0);
    const source = fs.readFileSync(file, "utf8");

    expect(source).toContain('<div className="flex ms-2 text-end">');
    // Template parts are converted, a token glued to an interpolation is not, attributes that are not classes are not.
    expect(source).toContain('className={`ps-4 ml-${size} ${open ? "me-1" : ""}`} data-testid="ml-2"');
    expect(source).toContain('<ArrowLeft className="h-4 w-4 me-2 rtl:-scale-x-100" />');
    expect(source).toContain('<Back className="rtl:-scale-x-100" />');
    // An expand/collapse chevron rotates instead; mirroring it would point it the wrong way.
    expect(source).toContain('<ChevronRight className={cn("h-4 w-4", open && "rotate-90")} />');
    expect(source).toContain(
      '<ChevronRight data-directional-icon="true" className={cn("h-4 w-4", open && "opacity-50")} />'
    );

    expect(countPhysicalUtilities(FIXTURE, file)).toBe(5);
    expect(countPhysicalUtilities(source, file)).toBe(0);
  });
});
