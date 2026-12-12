// Extracted from ./factoryBilingualSnapshotService.ts
import { type FactoryBilingualSnapshotTarget } from "./snapshotTargetScopeGuard";

const IDENTIFIER = /^[a-z_][a-z0-9_]*$/;

const SQL_RELATION_REFERENCE = /\b(?:FROM|JOIN)\s+([a-z_][a-z0-9_]*)\b/gi;

const target = (
  value: Omit<FactoryBilingualSnapshotTarget, "productIdExpression" | "articleCodeExpression"> &
    Partial<Pick<FactoryBilingualSnapshotTarget, "productIdExpression" | "articleCodeExpression">>
): FactoryBilingualSnapshotTarget => ({
  productIdExpression: "NULL",
  articleCodeExpression: "NULL",
  ...value,
});

/**
 * Code-owned target configuration. The *Expression fields are SQL fragments
 * written here by developers (never derived from requests or stored data); the
 * array and every entry are frozen so nothing can swap a fragment at runtime.
 */
export const FACTORY_BILINGUAL_SNAPSHOT_TARGETS: readonly Readonly<FactoryBilingualSnapshotTarget>[] = Object.freeze(
  [
    target({
      table: "factory_bales",
      arabicColumn: "product_name_ar",
      englishColumn: "product_name",
      companyExpression: "t.company_id",
      productIdExpression: "t.product_id",
      articleCodeExpression: "t.article_code",
      finalizedExpression: "t.finalized_at IS NOT NULL OR t.status IN ('FINALIZED','SOLD','DISPATCHED')",
    }),
    target({
      table: "customer_proforma_lines",
      arabicColumn: "product_name_ar",
      englishColumn: "product_name",
      companyExpression: "(SELECT p.company_id FROM customer_proformas p WHERE p.id=t.proforma_id)",
      articleCodeExpression: "t.article_code",
      finalizedExpression: "false",
    }),
    target({
      table: "customer_order_lines",
      arabicColumn: "bale_name_ar",
      englishColumn: "bale_name",
      companyExpression: "(SELECT o.company_id FROM customer_orders o WHERE o.id=t.order_id)",
      articleCodeExpression: "t.article_code",
      finalizedExpression:
        "EXISTS (SELECT 1 FROM customer_orders o WHERE o.id=t.order_id AND o.status IN ('FINALIZED','INVOICED','COMPLETED','CANCELLED'))",
    }),
    target({
      table: "customer_order_bales",
      arabicColumn: "bale_name_ar",
      englishColumn: "bale_name",
      companyExpression: "(SELECT o.company_id FROM customer_orders o WHERE o.id=t.order_id)",
      productIdExpression: "(SELECT b.product_id FROM factory_bales b WHERE b.id=t.bale_id)",
      articleCodeExpression:
        "COALESCE(t.article_code,(SELECT b.article_code FROM factory_bales b WHERE b.id=t.bale_id))",
      finalizedExpression:
        "EXISTS (SELECT 1 FROM customer_orders o WHERE o.id=t.order_id AND o.status IN ('FINALIZED','INVOICED','COMPLETED','CANCELLED'))",
    }),
    target({
      table: "customer_order_bales_history",
      arabicColumn: "bale_name_ar",
      englishColumn: "bale_name",
      companyExpression: "(SELECT o.company_id FROM customer_orders o WHERE o.id=t.order_id)",
      productIdExpression: "(SELECT b.product_id FROM factory_bales b WHERE b.id=t.bale_id)",
      articleCodeExpression:
        "COALESCE(t.article_code,(SELECT b.article_code FROM factory_bales b WHERE b.id=t.bale_id))",
      finalizedExpression: "true",
    }),
    target({
      table: "customer_order_expected_lines",
      arabicColumn: "product_name_ar",
      englishColumn: "product_name",
      companyExpression: "t.company_id",
      articleCodeExpression: "t.article_code",
      finalizedExpression:
        "EXISTS (SELECT 1 FROM customer_orders o WHERE o.id=t.order_id AND o.status IN ('FINALIZED','INVOICED','COMPLETED','CANCELLED'))",
    }),
    target({
      table: "factory_pos_sale_items",
      arabicColumn: "product_name_ar",
      englishColumn: "product_name",
      companyExpression: "(SELECT s.company_id FROM factory_pos_sales s WHERE s.id=t.sale_id)",
      productIdExpression: "t.product_id",
      articleCodeExpression: "t.article_code",
      finalizedExpression: "true",
    }),
    target({
      table: "customer_order_bale_removals",
      arabicColumn: "product_name_ar",
      englishColumn: "product_name",
      companyExpression: "(SELECT o.company_id FROM customer_orders o WHERE o.id=t.order_id)",
      productIdExpression: "(SELECT b.product_id FROM factory_bales b WHERE b.id=t.bale_id)",
      articleCodeExpression:
        "COALESCE(t.article_code,(SELECT b.article_code FROM factory_bales b WHERE b.id=t.bale_id))",
      finalizedExpression: "true",
    }),
    target({
      table: "factory_v3_load_bales",
      arabicColumn: "product_name_ar",
      englishColumn: "product_name",
      companyExpression: "(SELECT l.company_id FROM factory_v3_loads l WHERE l.id=t.load_id)",
      productIdExpression: "(SELECT b.product_id FROM factory_bales b WHERE b.id=t.bale_id)",
      articleCodeExpression:
        "COALESCE(t.article_code,(SELECT b.article_code FROM factory_bales b WHERE b.id=t.bale_id))",
      finalizedExpression: "false",
    }),
    target({
      table: "factory_invoice_loading_bales",
      arabicColumn: "product_name_ar",
      englishColumn: "product_name",
      companyExpression: "(SELECT l.company_id FROM factory_invoice_loadings l WHERE l.id=t.loading_id)",
      productIdExpression: "(SELECT b.product_id FROM factory_bales b WHERE b.id=t.bale_id)",
      articleCodeExpression:
        "COALESCE(t.article_code,(SELECT b.article_code FROM factory_bales b WHERE b.id=t.bale_id))",
      finalizedExpression: "false",
    }),
    target({
      table: "customer_dispatch_bale_scans",
      arabicColumn: "product_name_ar",
      englishColumn: "product_name",
      companyExpression: "(SELECT d.company_id FROM customer_dispatch_batches d WHERE d.id=t.batch_id)",
      productIdExpression: "(SELECT b.product_id FROM factory_bales b WHERE b.id=t.bale_id)",
      articleCodeExpression:
        "COALESCE(t.article_code,(SELECT b.article_code FROM factory_bales b WHERE b.id=t.bale_id))",
      finalizedExpression: "false",
    }),
    target({
      table: "bale_recode_items",
      arabicColumn: "product_name_ar",
      englishColumn: "product_name",
      companyExpression: "(SELECT s.company_id FROM bale_recode_sessions s WHERE s.id=t.session_id)",
      productIdExpression: "t.product_id",
      articleCodeExpression: "t.article_code",
      finalizedExpression: "true",
    }),
  ].map((item) => Object.freeze(item))
);

export function assertIdentifier(value: string): string {
  if (!IDENTIFIER.test(value)) throw new Error(`Unsafe SQL identifier: ${value}`);
  return value;
}

export function referencedTables(item: FactoryBilingualSnapshotTarget): string[] {
  const relations = new Set<string>([item.table, "factory_bale_products", "factory_categories"]);
  const expressions = [
    item.companyExpression,
    item.productIdExpression,
    item.articleCodeExpression,
    item.finalizedExpression ?? "",
  ];

  for (const expression of expressions) {
    SQL_RELATION_REFERENCE.lastIndex = 0;
    for (let match = SQL_RELATION_REFERENCE.exec(expression); match; match = SQL_RELATION_REFERENCE.exec(expression)) {
      relations.add(assertIdentifier(match[1]));
    }
  }

  return [...relations];
}
