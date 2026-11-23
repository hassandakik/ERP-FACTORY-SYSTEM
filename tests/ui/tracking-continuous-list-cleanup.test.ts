import { readModuleFamily } from "../../scripts/lib/readModuleFamily.mjs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

function source(path: string): string {
  return readModuleFamily(resolve(process.cwd(), path));
}

describe("tracking continuous-list cleanup", () => {
  it("has no user-facing page controls or obsolete page state", () => {
    const page = source("client/src/pages/GITContainers.tsx");

    expect(page).not.toContain("PaginationBar");
    expect(page).not.toContain("setPage(");
    expect(page).not.toContain("const [page,");
    expect(page).toContain("CONTAINER_CHUNK_SIZE");
  });

  it("keeps batching internal to the continuous loader", () => {
    const hook = source("client/src/pages/git-containers/usePaginatedGITContainers.ts");

    expect(hook).not.toContain("page: number;");
    expect(hook).toContain("withContinuousCursor");
    expect(hook).toContain("fetchNextPage");
    expect(hook).toContain("AbortSignal");
  });

  it("keeps cursor invariant failures as internal technical identifiers", () => {
    // The account-statement route module was split into focused statement
    // modules; the cursor identifiers live in the per-statement runners now.
    const route = [
      "server/routes/account-transaction-pagination/voucherEntryStatement.ts",
      "server/routes/account-transaction-pagination/customerBalanceStatement.ts",
    ]
      .map((modulePath) => source(modulePath))
      .join("\n");

    expect(route).toContain("account-statement-cursor-row-invalid");
    expect(route).toContain("customer-statement-cursor-row-invalid");
    expect(route).not.toContain("Unable to build account statement cursor");
  });

  it("keeps the quality reference synchronized with the zero type-escape rule", () => {
    const qualityProgram = source("docs/engineering/system-quality-program.md");

    // Type escapes are forbidden outright (scripts/audit-type-escapes.mjs,
    // ESLint no-explicit-any), so the reference figure is fixed at zero.
    expect(qualityProgram).toContain("| Type escapes (AST) | 0 total |");
  });
});
