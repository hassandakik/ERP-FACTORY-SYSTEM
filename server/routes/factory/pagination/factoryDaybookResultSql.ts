// Extracted from ./factoryDaybookPaginationRoutes.ts
import { normalizeSearchText } from "@shared/searchNormalization";
import { pageProductionMetaSql } from "./factoryProductionDaybookProjection";

export function daybookRowFilters(
  {
    search,
    optionalStatus,
    minAmount,
    maxAmount,
  }: { search: string; optionalStatus: string; minAmount: number; maxAmount: number },
  bind: (value: unknown) => string
): string[] {
  const outerConditions = [`dedup_rank = 1`];
  if (search) {
    const param = bind(`%${search}%`);
    const compactParam = bind(`%${normalizeSearchText(search)}%`);
    outerConditions.push(
      `(
            description ILIKE ${param}
            OR "txType" ILIKE ${param}
            OR regexp_replace(lower(COALESCE(description, '')), '[^[:alnum:]]+', '', 'g') LIKE ${compactParam}
            OR regexp_replace(lower(COALESCE("txType", '')), '[^[:alnum:]]+', '', 'g') LIKE ${compactParam}
          )`
    );
  }
  if (optionalStatus === "exclude") outerConditions.push(`optional = false`);
  else if (optionalStatus === "only") outerConditions.push(`optional = true`);
  if (Number.isFinite(minAmount)) outerConditions.push(`"amountCurrency"::numeric >= ${bind(minAmount)}`);
  if (Number.isFinite(maxAmount)) outerConditions.push(`"amountCurrency"::numeric <= ${bind(maxAmount)}`);

  return outerConditions;
}

interface DaybookResultOptions {
  companyParam: string;
  typesOnly: boolean;
  optionsOnly: boolean;
  includeProduction: boolean;
  outerConditions: string[];
  sortDirection: "ASC" | "DESC";
  limitParam: string | null;
  offsetParam: string | null;
}

/** Assemble the requested result over the same authorized real, voucher and production sources. */
export function factoryDaybookResultSql(options: DaybookResultOptions): string {
  const {
    companyParam,
    typesOnly,
    optionsOnly,
    includeProduction,
    outerConditions,
    sortDirection,
    limitParam,
    offsetParam,
  } = options;
  // Only stored entries can repeat an invoice or order, so only they are
  // ranked. Ranking the production rows too sorted every bale entry on disk.
  const columns = (rank: string) => (typesOnly ? '"txType"' : `*, ${rank} AS dedup_rank, NULL::int[] AS bale_ids`);
  const latestPerReference = `CASE WHEN "txType" IN ('INVOICE','INVOICE_REVERTED','ORDER_VERIFIED','ORDER_CANCELLED') AND "referenceId" IS NOT NULL
          THEN ROW_NUMBER() OVER (PARTITION BY "txType", "referenceId" ORDER BY ABS(id) DESC)
          ELSE 1 END`;
  const combined = `combined AS (
    SELECT ${columns(latestPerReference)} FROM real_rows
    UNION ALL SELECT ${columns("1")} FROM synthetic_rows
    ${includeProduction ? `UNION ALL SELECT ${typesOnly ? '"txType"' : "*"} FROM production_rows` : ""}
  )`;
  const typeList = 'SELECT DISTINCT "txType"';
  const typeFilter = `WHERE "txType" <> 'WORKER_EDITED' ORDER BY "txType"`;
  if (typesOnly) return `${combined} ${typeList} FROM combined ${typeFilter}`;

  const filtered = `${combined},
    filtered AS (
      SELECT * FROM combined WHERE ${outerConditions.join(" AND ")}
    )`;
  if (optionsOnly) return `${filtered} ${typeList} FROM filtered ${typeFilter}`;

  const order = `ORDER BY sort_date ${sortDirection}, ABS(id) ${sortDirection}, id ${sortDirection}`;
  const metaJson = includeProduction
    ? `CASE WHEN bale_ids IS NULL THEN "metaJson" ELSE ${pageProductionMetaSql(companyParam)} END`
    : `"metaJson"`;
  return `${filtered}, page_rows AS (
      SELECT id, "companyId", "txDate", "txType", "referenceId", "referenceTable", description,
        "metaJson", "currencyCode", "amountCurrency", "fxRateToUsd", "amountUsd", "effectiveDate",
        "createdAt", "createdBy", optional, "voucherNumber", sort_date, bale_ids
      FROM filtered ${order} LIMIT ${limitParam} OFFSET ${offsetParam}
    )
    SELECT (SELECT COUNT(*)::int FROM filtered) AS total,
      COALESCE((SELECT jsonb_agg(to_jsonb(page_rows) - 'sort_date' - 'bale_ids' || jsonb_build_object('metaJson', ${metaJson}) ${order}) FROM page_rows), '[]'::jsonb) AS items`;
}
