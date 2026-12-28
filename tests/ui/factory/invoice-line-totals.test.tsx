import type { ComponentProps, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { FactoryInvoiceLinesTable } from "@/pages/factory/invoice-detail-bilingual/FactoryInvoiceLinesTable";

const state = vi.hoisted(() => ({ limit: -1, phone: false }));
vi.mock("@/components/ui/table", () => ({
  Table: ({ children }: { children: ReactNode }) => <table>{children}</table>,
  TableHead: "th",
  TableRow: "tr",
  TableCell: "td",
  TableHeader: "thead",
  TableBody: "tbody",
  TableFooter: "tfoot",
}));
vi.mock("@/components/ui/card", () => ({ Card: "div" }));
vi.mock("@/components/ui/numeric-input", () => ({ NumericInput: "input" }));
vi.mock("lucide-react", () => ({ Pencil: "i" }));
vi.mock("@/hooks/use-escape-back", () => ({ useEscapeBack: () => undefined }));
vi.mock("@/hooks/use-erp-phone-layout", () => ({ useErpPhoneLayout: () => state.phone }));
vi.mock("@/contexts/CompanyContext", () => ({ useCompany: () => ({ selectedCompany: { id: 1 } }) }));
vi.mock("@/pages/stock-ledger/columnFilterParts", () => ({
  ColumnFilterToolbar: ({ children }: { children: ReactNode }) => <nav>{children}</nav>,
}));
vi.mock("@/lib/format/numbers", () => ({ formatCount: String, formatNumber: String }));
vi.mock("@/i18n/moduleCatalog", () => ({ useModuleTranslation: () => ({ t: String }) }));
vi.mock("@/i18n/catalog/factory-sales", () => ({
  factorySalesCatalog: {},
  factorySalesText: String,
  FactorySalesMessage: () => null,
}));
vi.mock("@/hooks/useLoadedTableColumnMenus", () => ({
  defineLoadedTableColumns: (fields: string[], labels: Record<string, string>) => ({ fields, labels }),
  useLoadedTableColumnMenus: (rows: unknown[]) => ({
    active: state.limit >= 0,
    filteredRows: rows.slice(0, state.limit),
    render: (field: string, surface: string) => (
      <button>
        {surface}-{field}
      </button>
    ),
    clear: () => undefined,
  }),
}));

function render(limit: number, isAdmin = true, phone = false) {
  Object.assign(state, { limit, phone });
  const sortedLines = [
    { articleCode: "A", baleName: "A", qty: 1, totalWeight: 20, totalPrice: 55 },
    { articleCode: "B", baleName: "B", qty: 5, totalWeight: 95, totalPrice: 500 },
  ];
  const props = {
    m: { isAdmin, repriceArticleMutation: { isPending: false }, recordChanges: {} },
    v: { sortedLines, isFinalized: true },
    order: { companyId: 1, status: "FINALIZED" },
  } as unknown as ComponentProps<typeof FactoryInvoiceLinesTable>;
  const html = renderToStaticMarkup(<FactoryInvoiceLinesTable {...props} />);
  const totals = html
    .split(/<tfoot[^>]*>/)[1]
    .split("</tfoot>")[0]
    .replace(/<[^>]+>/g, " ")
    .trim()
    .split(/\s+/);
  return { html, totals };
}

it("puts all five desktop menus in the header and sums invoice lines", () => {
  const { html, totals } = render(-1);
  expect(html).not.toContain("<nav");
  expect(
    html
      .split("</thead>")[0]
      .split("<thead")[1]
      .match(/desktop-/g)
  ).toHaveLength(5);
  expect(totals).toEqual(["factory-sales.total", "6", "115", "555"]);
});
it("totals only matching lines and handles zero results", () => {
  expect(render(1).totals).toEqual(["factory-sales.total", "1", "20", "55"]);
  expect(render(0).totals).toEqual(["factory-sales.total", "0", "0", "0"]);
});
it("keeps phone controls available and hides restricted prices", () => {
  const { html, totals } = render(1, false, true);
  expect(html.match(/mobile-/g)).toHaveLength(5);
  expect(html).not.toContain("desktop-");
  expect(totals).toEqual(["factory-sales.total", "1", "20"]);
});
