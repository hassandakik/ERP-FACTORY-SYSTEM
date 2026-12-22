// Extracted from ./registerOrderVerificationSummaryRoutes.ts
import { db } from "../../../../db";
import { factoryBaleProducts } from "@shared/schema";
import { and, eq, inArray, sql } from "drizzle-orm";
import { resultRows } from "../../../../lib/queryResult";
import { getLoadingPlanKind, mergeNewProformaArticles, usesLiveMasterProforma } from "../shared/proformaPlan";
import { toMoney } from "../../../../lib/money";
import { type RawProformaLineRow } from "./verification-summary-types";
import type { loadOrderVerificationContext } from "./loadOrderVerificationContext";

export async function buildOrderVerificationProformaPlan(
  {
    order,
    companyId,
    orderId,
    loadedByArticle,
  }: Pick<
    Extract<Awaited<ReturnType<typeof loadOrderVerificationContext>>, { done: false }>,
    "order" | "companyId" | "orderId" | "loadedByArticle"
  >,
  proformaLines: RawProformaLineRow[]
) {
  const proformaByArticle: Record<
    string,
    {
      articleCode: string;
      productName: string;
      expectedQty: number;
      pricePerBale: string;
      pricingMode: string;
      pricePerKg: number;
    }
  > = {};

  if (order.proformaIdUsed) {
    // The master proforma is reusable. A continuation instead has a frozen,
    // remaining-only expected plan; verification must compare THIS order
    // against that plan rather than resetting to the original proforma.
    // Keep raw reads for the existing schema-drift tolerant endpoint.
    const rawProformaResult = await db.execute(
      sql`SELECT * FROM customer_proforma_lines WHERE proforma_id = ${order.proformaIdUsed}`
    );
    proformaLines = resultRows<RawProformaLineRow>(rawProformaResult);

    const rawExpectedResult = await db.execute(
      sql`SELECT article_code, product_name, expected_qty, proforma_line_id
              FROM customer_order_expected_lines
              WHERE company_id = ${companyId}
                AND order_id = ${orderId}
                AND proforma_id = ${order.proformaIdUsed}`
    );
    const expectedPlan = resultRows<{
      article_code: string;
      product_name: string | null;
      expected_qty: number;
      proforma_line_id: number | null;
    }>(rawExpectedResult);

    const originalsById = new Map(proformaLines.map((line) => [Number(line.id), line]));
    const originalsByCode = new Map<string, RawProformaLineRow>();
    collectProformaLines(proformaLines, originalsByCode);
    const savedPlanLines: RawProformaLineRow[] = expectedPlan.map((line) => {
      const source =
        originalsById.get(Number(line.proforma_line_id)) || originalsByCode.get(line.article_code.trim().toLowerCase());
      return {
        article_code: line.article_code,
        product_name: line.product_name ?? source?.product_name ?? source?.productName ?? line.article_code,
        quantity: Number(line.expected_qty),
        price_per_bale: source?.price_per_bale ?? source?.pricePerBale ?? "0",
        pricing_mode: source?.pricing_mode ?? source?.pricingMode ?? "per_bale",
        price_per_kg: source?.price_per_kg ?? source?.pricePerKg ?? null,
      };
    });
    // An already-running loading has a saved plan, but a NEW article added
    // to its master proforma must still appear in Proforma vs Loaded.
    // Preserve customized/continuation quantities and finalized history.
    const planKind = await getLoadingPlanKind(db, companyId, orderId);
    const planLines = usesLiveMasterProforma(order.status, planKind)
      ? proformaLines
      : mergeNewProformaArticles(
          savedPlanLines,
          proformaLines,
          planKind === "continuation" && !["VERIFIED", "FINALIZED", "CANCELLED"].includes(order.status),
          order.createdAt
        );
    // Isolated per-container supplements are additive to the reusable
    // proforma/continuation plan, never edits to customer_proforma_lines.
    const extraPlanResult = await db.execute(sql`
          SELECT article_code, product_name, expected_qty AS quantity,
                 price_per_bale::text AS price_per_bale, 'per_bale' AS pricing_mode
          FROM customer_order_extra_expected_lines
          WHERE company_id = ${companyId} AND order_id = ${orderId}
        `);
    const extraPlanLines = resultRows<RawProformaLineRow>(extraPlanResult);
    const processPlanLinesextraPlanLines = () => {
      for (const pl of [...planLines, ...extraPlanLines]) {
        const articleCode = articleCodeForLine(pl);
        if (!articleCode) continue;
        const pMode = resolvePricingMode(pl);
        const pkgRate = toMoney(pl.price_per_kg ?? pl.pricePerKg).toNumber();
        const previous = proformaByArticle[articleCode];
        const applyPrevious = () => {
          if (previous) {
            // The supplemental quantity adds to the master request, but this
            // container uses its captured agreed price for the whole article.
            addExpectedQuantity(previous, pl, extraPlanLines, pMode, pkgRate);
          } else {
            proformaByArticle[articleCode] = {
              articleCode,
              productName: pl.product_name ?? pl.productName ?? articleCode,
              expectedQty: Number(pl.quantity ?? 0),
              pricePerBale: pl.price_per_bale ?? pl.pricePerBale ?? "0",
              pricingMode: pMode,
              pricePerKg: pkgRate,
            };
          }
        };
        applyPrevious();
        if (loadedByArticle[articleCode]) {
          loadedByArticle[articleCode].pricingMode = pMode;
          loadedByArticle[articleCode].pricePerKg = pkgRate;
        }
      }
    };
    processPlanLinesextraPlanLines();
  }

  // Look up authoritative product names from factoryBaleProducts.
  // Some stored names are stale or were saved as the article code itself —
  // use the catalogue name when available.
  const allCodes = [...new Set([...Object.keys(loadedByArticle), ...Object.keys(proformaByArticle)])].filter(
    (c) => c !== "UNKNOWN"
  );

  const productNameMap: Record<string, string> = {};
  if (allCodes.length > 0) {
    const rows = await db
      .select({ articleCode: factoryBaleProducts.articleCode, name: factoryBaleProducts.name })
      .from(factoryBaleProducts)
      .where(and(eq(factoryBaleProducts.companyId, companyId), inArray(factoryBaleProducts.articleCode, allCodes)));
    for (const r of rows) {
      if (r.articleCode && r.name) productNameMap[r.articleCode] = r.name;
    }
  }

  // Apply authoritative names — prefer catalogue name, fall back to stored name, last resort = code
  const resolveName = (code: string, storedName: string) =>
    productNameMap[code] || (storedName !== code ? storedName : null) || code;

  for (const [code, entry] of Object.entries(loadedByArticle)) {
    entry.productName = resolveName(code, entry.productName);
  }
  for (const [code, entry] of Object.entries(proformaByArticle)) {
    entry.productName = resolveName(code, entry.productName);
  }
  return { proformaByArticle, allCodes, proformaLines };
}

function collectProformaLines(proformaLines: RawProformaLineRow[], originalsByCode: Map<string, RawProformaLineRow>) {
  for (const line of proformaLines) {
    const code = String(line.article_code ?? line.articleCode ?? "")
      .trim()
      .toLowerCase();
    if (code && !originalsByCode.has(code)) originalsByCode.set(code, line);
  }
}

function addExpectedQuantity(
  previous: {
    articleCode: string;
    productName: string;
    expectedQty: number;
    pricePerBale: string;
    pricingMode: string;
    pricePerKg: number;
  },
  pl: RawProformaLineRow,
  extraPlanLines: RawProformaLineRow[],
  pMode: string,
  pkgRate: number
) {
  previous.expectedQty += Number(pl.quantity ?? 0);
  if (extraPlanLines.includes(pl)) {
    previous.pricePerBale = pl.price_per_bale ?? pl.pricePerBale ?? "0";
    previous.pricingMode = pMode;
    previous.pricePerKg = pkgRate;
  }
}

function articleCodeForLine(pl: RawProformaLineRow) {
  return String(pl.article_code ?? pl.articleCode ?? "").trim();
}

function resolvePricingMode(pl: RawProformaLineRow) {
  return pl.pricing_mode ?? pl.pricingMode ?? "per_bale";
}
