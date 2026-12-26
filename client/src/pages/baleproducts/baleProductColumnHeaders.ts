import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { FactoryBaleProduct } from "@shared/schema";
import { baleproductsText } from "@/i18n/catalog/baleproducts";

type FilterRow = FactoryBaleProduct & { filterCategory?: string };

export const activeBaleProductColumns = defineLoadedTableColumns(
  ["articleCode", "name", "nameAr", "category", "source", "weight", "productionPrice", "sellingPrice"] as const,
  {
    get articleCode() {
      return baleproductsText("baleproducts.articleCode");
    },
    get name() {
      return baleproductsText("baleproducts.name");
    },
    get nameAr() {
      return baleproductsText("baleproducts.arabicName");
    },
    get category() {
      return baleproductsText("baleproducts.category");
    },
    get source() {
      return baleproductsText("baleproducts.source");
    },
    get weight() {
      return baleproductsText("baleproducts.wtBaleKg");
    },
    get productionPrice() {
      return baleproductsText("baleproducts.productionPrice");
    },
    get sellingPrice() {
      return baleproductsText("baleproducts.sellingPrice");
    },
  },
  {
    articleCode: "text",
    name: "text",
    nameAr: "text",
    category: "text",
    source: "text",
    weight: "number",
    productionPrice: "number",
    sellingPrice: "number",
  },
  {
    articleCode: (row: FilterRow) => row.articleCode || null,
    name: (row) => row.name || null,
    nameAr: (row) => row.nameAr || null,
    category: (row) => row.filterCategory || null,
    source: (row) => row.source || null,
    weight: (row) => row.weightPerBaleKg || null,
    productionPrice: (row) => row.productionPrice || null,
    sellingPrice: (row) => row.sellingPrice || null,
  }
);

export const hiddenBaleProductColumns = defineLoadedTableColumns(
  ["articleCode", "name", "category", "source"] as const,
  {
    get articleCode() {
      return baleproductsText("baleproducts.articleCode");
    },
    get name() {
      return baleproductsText("baleproducts.name");
    },
    get category() {
      return baleproductsText("baleproducts.category");
    },
    get source() {
      return baleproductsText("baleproducts.source");
    },
  },
  { articleCode: "text", name: "text", category: "text", source: "text" },
  {
    articleCode: (row: FilterRow) => row.articleCode || null,
    name: (row) => row.name || null,
    category: (row) => row.filterCategory || null,
    source: (row) => row.source || null,
  }
);
