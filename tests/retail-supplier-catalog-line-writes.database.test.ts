/**
 * A supplier price list line in the retail catalogue: it opens the style and
 * colour/size once, later lists only refresh prices and fill in what is
 * missing, and a clash with another style, SKU or barcode is refused.
 */
import { describe, expect, it } from "vitest";

import { db } from "../server/db";
import {
  writeRetailSupplierCatalogLineTx,
  type RetailSupplierCatalogWriteLine,
} from "../server/services/retail/retail-supplier-catalog-batch/retailSupplierCatalogWrites";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const line = (over: Partial<RetailSupplierCatalogWriteLine> = {}): RetailSupplierCatalogWriteLine => ({
  name: "Runner",
  brand: "Swift",
  category: "Shoes",
  color: "",
  size: " ",
  barcode: " B-1 ",
  barcodeSource: "import",
  sellingPrice: 30,
  costPrice: 12.5,
  imageUrls: [],
  ...over,
});
const photo = (id: number) => `/api/retail/media/${id}`;
const write = (w: FactoryWorld, over: Partial<RetailSupplierCatalogWriteLine> = {}, companyId = w.companyId) =>
  db.transaction((tx) => writeRetailSupplierCatalogLineTx(tx, companyId, line(over)));
const variants = (w: FactoryWorld) =>
  w.q(
    `SELECT color, size, sku, barcode, cost::float8 AS cost, selling_price::float8 AS price, image_urls
       FROM retail_product_variants WHERE company_id = $1 ORDER BY id`,
    [w.companyId]
  );
const products = (w: FactoryWorld) =>
  w.q("SELECT code, name, category, description, image_urls FROM retail_products WHERE company_id = $1 ORDER BY id", [
    w.companyId,
  ]);

describe("supplier lines in the retail catalogue", () => {
  it("open a style once, then refresh its prices and fill in a missing photo and SKU", async () => {
    await withFactoryWorld(
      async (w) => {
        const first = await write(w);
        expect(first).toMatchObject({ newProduct: true, newVariant: true });
        const again = await write(w, {
          name: " RUNNER ",
          color: "default",
          size: "one size",
          barcode: "B-1",
          sku: " SW-1 ",
          sellingPrice: 35,
          costPrice: 13,
          imageUrls: [photo(1), photo(2)],
        });
        expect(again).toEqual({ ...first, newProduct: false, newVariant: false });
        // A later list repeats one photo and brings more than a variant can hold.
        await write(w, { barcode: "B-1", sku: "sw-1", imageUrls: [photo(2), photo(3), photo(4), photo(5)] });
        expect(await variants(w)).toEqual([
          {
            color: "Default",
            size: "One Size",
            sku: "SW-1",
            barcode: "B-1",
            cost: 12.5,
            price: 30,
            image_urls: [photo(1), photo(2), photo(3), photo(4)],
          },
        ]);
        expect(await products(w)).toEqual([
          { code: "RTL-swift-runner", name: "Runner", category: "Shoes", description: null, image_urls: [photo(1)] },
        ]);
        const black = await write(w, { color: "Black", size: "42", barcode: "B-2", sku: "SW-2" });
        expect(black).toMatchObject({ productId: first.productId, newProduct: false, newVariant: true });
      },
      { companyType: "retail" }
    );
  });

  it("put a style without a brand under Other, with a code even when its name has no letters", async () => {
    await withFactoryWorld(
      async (w) => {
        await write(w, { brand: " ", description: " Cotton ", imageUrls: [photo(7)] });
        await write(w, { brand: "!!", name: "??", barcode: "B-9" });
        expect(await products(w)).toEqual([
          {
            code: "RTL-other-no-brand-runner",
            name: "Runner",
            category: "Shoes",
            description: "Cotton",
            image_urls: [photo(7)],
          },
          { code: "RTL-item", name: "??", category: "Shoes", description: null, image_urls: [] },
        ]);
      },
      { companyType: "retail" }
    );
  });

  it("refuse an incomplete line, a clash with another variant, and an ambiguous style", async () => {
    await withFactoryWorld(
      async (w) => {
        const { productId } = await write(w, { sku: "SW-1" });
        await write(w, { color: "Black", barcode: "B-2", sku: "SW-2" });
        const refused = (over: Partial<RetailSupplierCatalogWriteLine>, message: string, companyId = w.companyId) =>
          expect(write(w, over, companyId), JSON.stringify(over)).rejects.toThrow(message);
        const incomplete = "Company, brand/style, category and resolved barcode are required";
        for (const over of [{ name: " " }, { category: "" }, { barcode: " " }]) await refused(over, incomplete);
        await refused({}, incomplete, 0);
        for (const over of [{ costPrice: -1 }, { costPrice: NaN }, { sellingPrice: -1 }, { sellingPrice: Infinity }])
          await refused(over, "Invalid supplier unit cost or selling price");
        for (const imageUrls of [["file:///x"], [1, 2, 3, 4, 5].map(photo)])
          await refused({ imageUrls }, "Invalid retail supplier photo references (maximum 4 per variant)");
        await refused({ sku: "sw-2", barcode: "B-1" }, "SKU already belongs to another variant: sw-2");
        await refused({ barcode: "b-2" }, "Barcode already belongs to another variant: b-2");
        await refused({ barcode: "B-3" }, "Existing variant barcode cannot be changed");
        await refused({ barcode: "B-1", sku: "SW-3" }, "Existing variant SKU cannot be changed by supplier import");
        // Other punctuation, but the same product code.
        await refused({ name: "Runner!", barcode: "B-4" }, "Retail style code conflict: RTL-swift-runner");

        const insert = rowInserter(w.one);
        await insert("retail_product_variants", {
          company_id: w.companyId,
          product_id: productId,
          color: "DEFAULT",
          size: "One  Size",
          barcode: "B-5",
        });
        await refused({ barcode: "B-1" }, "Ambiguous color/size variant for supplier stock");
        const [{ brand_id }] = await w.q<{ brand_id: number }>("SELECT brand_id FROM retail_products WHERE id = $1", [
          productId,
        ]);
        await insert("retail_products", { company_id: w.companyId, code: "X", name: "runner", brand_id });
        await refused({ barcode: "B-1" }, "Ambiguous retail style: Swift / Runner");
        expect(await variants(w)).toHaveLength(3);
      },
      { companyType: "retail" }
    );
  });
});
