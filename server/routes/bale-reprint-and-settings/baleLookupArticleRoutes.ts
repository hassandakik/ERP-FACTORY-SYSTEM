/**
 * Bale lookup by article code or factory product name (GET /api/lookup/article/:articleCode).
 *
 * Registered first by registerBaleLookupRoutes in baleLookupRoutes.ts, at the
 * original position.
 */
import { sendNoCompanySelected } from "../../lib/noCompanySelected";
import { normalizeSearchText } from "@shared/searchNormalization";
import type { Express } from "express";
import { sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { eq, and, or, sql, inArray } from "drizzle-orm";
import { db } from "../../db";
import { storage } from "../../storage";
import { requireAuth } from "../../auth";
import { factoryBaleProducts, factoryBales } from "@shared/schema";
import { resolveActiveCompanyId } from "../helpers/resolveActiveCompanyId";

export function registerBaleLookupArticleRoutes(app: Express) {
  // Lookup by article code or item name
  app.get("/api/lookup/article/:articleCode", requireAuth, async (req, res) => {
    try {
      const companyId = resolveActiveCompanyId(req);
      if (!companyId) {
        return sendNoCompanySelected(res);
      }

      const search = req.params.articleCode.trim();
      const normalized = normalizeSearchText(search);
      if (!normalized) return res.json({ product: null, labelPrints: [] });

      const productSelection = {
        id: factoryBaleProducts.id,
        name: factoryBaleProducts.name,
        code: factoryBaleProducts.code,
        articleCode: factoryBaleProducts.articleCode,
        active: factoryBaleProducts.active,
      };
      const companyScope = eq(factoryBaleProducts.companyId, companyId);
      const normalizedName = sql`regexp_replace(lower(coalesce(${factoryBaleProducts.name}::text, '')), '[^[:alnum:]]+', '', 'g')`;
      const normalizedArticle = sql`regexp_replace(lower(coalesce(${factoryBaleProducts.articleCode}::text, '')), '[^[:alnum:]]+', '', 'g')`;
      const requestedId = req.query.factoryProductId;
      const explicitSelection = requestedId !== undefined;
      const productId = typeof requestedId === "string" ? Number(requestedId) : NaN;
      const hasInvalidProductSelection = () => explicitSelection && !validProductId(productId);
      if (hasInvalidProductSelection()) {
        return res.status(400).json({ message: "Invalid product selection" });
      }
      // Keep existing exact article-code lookup precedence.
      const [erpProduct, labelPrints, articleMatches] = await Promise.all([
        explicitSelection ? Promise.resolve(undefined) : storage.getBaleProductByArticleCode(search, companyId),
        explicitSelection ? Promise.resolve([]) : storage.getBaleLabelPrintsByArticle(search, companyId),
        db
          .select(productSelection)
          .from(factoryBaleProducts)
          .where(
            and(
              companyScope,
              explicitSelection ? eq(factoryBaleProducts.id, productId) : sql`${normalizedArticle} = ${normalized}`
            )
          ),
      ]);
      let factoryProductRows = articleMatches;
      const hasProductFoundCompany = () => explicitSelection && factoryProductRows.length !== 1;
      if (hasProductFoundCompany()) {
        return res.status(404).json({ message: "Product not found in this company" });
      }
      let nameLookup = explicitSelection;
      const matchesExplicitSelectionErpProduct = () =>
        !explicitSelection && !erpProduct && !factoryProductRows.length && !labelPrints.length;
      if (matchesExplicitSelectionErpProduct()) {
        const exactNames = await db
          .select(productSelection)
          .from(factoryBaleProducts)
          .where(and(companyScope, sql`${normalizedName} = ${normalized}`))
          .orderBy(factoryBaleProducts.name, factoryBaleProducts.id)
          .limit(50);
        factoryProductRows = exactNames.length
          ? exactNames
          : await db
              .select(productSelection)
              .from(factoryBaleProducts)
              .where(and(companyScope, sql`${normalizedName} LIKE ${"%" + normalized + "%"}`))
              .orderBy(factoryBaleProducts.name, factoryBaleProducts.id)
              .limit(50);
        if (factoryProductRows.length > 1) {
          return res.json({ product: null, labelPrints: [], matchingProducts: factoryProductRows });
        }
        nameLookup = factoryProductRows.length === 1;
      }
      const { articleCode, displayProduct, prints } = await resolveProductLabels(
        { nameLookup, search, companyId },
        factoryProductRows[0],
        erpProduct,
        labelPrints
      );
      const factoryProductIds = factoryProductRows.map((p) => p.id);

      const allEntries = await articleEntries(companyId, articleCode, factoryProductIds, prints);
      const buildProductDisplayProductLabelResponse = () => ({
        product: displayProduct || null,
        labelPrints: allEntries,
      });
      res.json(buildProductDisplayProductLabelResponse());
    } catch (error: unknown) {
      logger.error("Error looking up article:", { error: error });
      sendHttpError(res, error);
    }
  });
}

type PrintedLabels = Awaited<ReturnType<typeof storage.getBaleLabelPrintsByArticle>>;
type FactoryProduct = Pick<typeof factoryBaleProducts.$inferSelect, "id" | "name" | "code" | "articleCode" | "active">;

async function resolveProductLabels(
  { nameLookup, search, companyId }: { nameLookup: boolean; search: string; companyId: number },
  factoryProduct: FactoryProduct | undefined,
  erpProduct: Awaited<ReturnType<typeof storage.getBaleProductByArticleCode>> | undefined,
  labelPrints: PrintedLabels
) {
  // A name lookup must load the selected product's real article references, not
  // use its name as an article code. Product-ID matching also includes unprinted bales.
  const articleCode = nameLookup ? factoryProduct?.articleCode || factoryProduct?.code || search : search;
  if (nameLookup && factoryProduct) {
    labelPrints = await storage.getBaleLabelPrintsByArticle(articleCode, companyId);
    erpProduct = undefined;
  }
  const displayProduct =
    erpProduct ||
    (factoryProduct ? { ...factoryProduct, weightPerBaleKg: null, description: null, categoryId: null } : null);
  return { articleCode, displayProduct, prints: labelPrints };
}

async function articleEntries(
  companyId: number,
  articleCode: string,
  factoryProductIds: number[],
  labelPrints: PrintedLabels
) {
  // Enrich each label print with bale status so non-admin users can see deleted bales
  const refNumbers = labelPrints.map((lp) => lp.referenceNumber).filter(Boolean);
  const coveredRefs = new Set(refNumbers);
  const baleStatusMap = await readBaleStatuses(companyId, refNumbers);
  const enrichedLabelPrints = labelPrints.map((lp) => ({
    ...lp,
    baleStatus: baleStatusMap[lp.referenceNumber] ?? null,
  }));

  // Also find bales in factory_bales that have this articleCode (directly on the bale row,
  // or via productId → factory_bale_products) but have NO label print entry yet.
  // These are manually imported bales, system-created bales, or produced bales never printed.
  let directBalesWhereClause;
  if (factoryProductIds.length > 0) {
    directBalesWhereClause = and(
      eq(factoryBales.companyId, companyId),
      or(
        sql`regexp_replace(lower(coalesce(${factoryBales.articleCode}::text, '')), '[^[:alnum:]]+', '', 'g') = ${normalizeSearchText(articleCode)}`,
        inArray(factoryBales.productId, factoryProductIds)
      )
    );
  } else {
    directBalesWhereClause = and(
      eq(factoryBales.companyId, companyId),
      sql`regexp_replace(lower(coalesce(${factoryBales.articleCode}::text, '')), '[^[:alnum:]]+', '', 'g') = ${normalizeSearchText(articleCode)}`
    );
  }

  const directBalesRaw = await db
    .select({
      id: factoryBales.id,
      referenceNumber: factoryBales.referenceNumber,
      weightKg: factoryBales.weightKg,
      status: factoryBales.status,
      createdAt: factoryBales.createdAt,
    })
    .from(factoryBales)
    .where(directBalesWhereClause);

  // Only include bales not already covered by a label print
  const uncoveredBales = directBalesRaw.filter((b) => b.referenceNumber && !coveredRefs.has(b.referenceNumber));

  // Synthesize label-print-like entries (negative ID to avoid collision with real print IDs)
  const syntheticEntries = uncoveredBales.map((b) => ({
    id: -b.id,
    referenceNumber: b.referenceNumber,
    approxWeightKg: b.weightKg,
    articleCode,
    companyId,
    printedAt: null,
    scannedAt: null,
    scannedByUserId: null,
    scannedByName: null,
    baleStatus: b.status,
    _synthetic: true,
  }));

  // Merge: real label prints first, then synthetic entries sorted by reference number
  const allEntries = [
    ...enrichedLabelPrints,
    ...syntheticEntries.sort((a, b) => a.referenceNumber.localeCompare(b.referenceNumber)),
  ];
  return allEntries;
}

function validProductId(productId: number) {
  return Number.isSafeInteger(productId) && productId > 0;
}

async function readBaleStatuses(companyId: number, refNumbers: string[]) {
  const baleStatusMap: Record<string, string> = {};
  if (refNumbers.length > 0) {
    const baleRows = await db
      .select({ referenceNumber: factoryBales.referenceNumber, status: factoryBales.status })
      .from(factoryBales)
      .where(and(eq(factoryBales.companyId, companyId), inArray(factoryBales.referenceNumber, refNumbers)));
    for (const b of baleRows) {
      if (b.referenceNumber) baleStatusMap[b.referenceNumber] = b.status;
    }
  }

  return baleStatusMap;
}
