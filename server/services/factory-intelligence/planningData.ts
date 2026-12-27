/** Destination demand and free factory stock for planning, read only where the asking user has access. */
import { sql } from "drizzle-orm";
import { db, pool } from "../../db";
import { resultRows } from "../../lib/queryResult";
import { type ItemMarketAnalysisContext, reportLocations } from "../../routes/stats/itemMarketAnalysisCompanySections";
import { type ItemMarketCompany, selectItemMarketCompanies } from "../stats/itemMarketAnalysisCompanySections";
import { CompanyAccessError, getAccessibleCompanyIds } from "../../security/companyAccessBoundary";
import { StockInSalesLocationAccessError } from "../reports/stockInSalesLocationAccess";
import { mhdIdentitySql } from "../reports/mhdIdentityQuery";
import { matchMhdItems, type MhdIdentity } from "../reports/mhdItemMatching";
import { createTenantDatabaseScope, runWithDatabaseScopeRuntimeContext } from "../security/databaseScopeRuntimeContext";
import type { MhdPerformance } from "@shared/mhdInventory";
import { type ReportContext, warn } from "./reportContext";
import { stockCte } from "./stockSql";

export interface FactoryItem {
  item: string;
  name: string;
  category: string;
  stock: number;
  /** In stock and on no open order or proforma reservation. */
  free: number;
  kgPerBale: number | null;
}

type ItemRow = {
  item: string;
  code: string | null;
  name: string;
  category: string;
  stock: string;
  held: string;
  reserved: string;
  kg_per_bale: string | null;
};

export async function loadFactoryItems(
  context: ReportContext
): Promise<{ items: FactoryItem[]; identities: MhdIdentity[] }> {
  const { companyId } = context;
  const rows = resultRows<ItemRow>(
    await db.execute(sql`
      WITH ${stockCte(context)},
      product AS (
        SELECT DISTINCT ON (p.article_code) p.article_code AS item, p.code, p.name, COALESCE(c.name, '(not recorded)') AS category,
               COALESCE(NULLIF(p.weight_per_bale_kg, 0), NULLIF(p.default_weight_kg, 0)) AS weight
          FROM factory_bale_products p LEFT JOIN factory_categories c ON c.id = p.category_id AND c.company_id = ${companyId}
         WHERE p.company_id = ${companyId} AND p.deleted_at IS NULL AND BTRIM(COALESCE(p.article_code, '')) <> ''
         ORDER BY p.article_code, p.active DESC, p.id DESC
      ),
      on_order AS (
        SELECT cob.bale_id FROM customer_order_bales cob JOIN customer_orders co ON co.id = cob.order_id
         WHERE co.company_id = ${companyId} AND co.deleted_at IS NULL
           AND co.status IN ('DRAFT', 'LOADING', 'PENDING_VERIFICATION', 'VERIFIED') AND cob.bale_id IS NOT NULL
      ),
      held AS (
        SELECT s.item, COUNT(*) AS stock, COUNT(*) FILTER (WHERE s.status <> 'IN_STOCK' OR s.id IN (SELECT bale_id FROM on_order)) AS held, AVG(NULLIF(s.kg, 0)) AS weight
          FROM stock s GROUP BY s.item
      ),
      reserved AS (
        SELECT r.article_code AS item, SUM(r.reserved_qty) AS qty FROM proforma_stock_reservations r
          JOIN customer_proformas cp ON cp.id = r.proforma_id AND cp.company_id = ${companyId} AND cp.deleted_at IS NULL AND cp.is_active
         WHERE r.company_id = ${companyId} GROUP BY 1
      )
      SELECT product.item, product.code, product.name, product.category, COALESCE(held.stock, 0) AS stock, COALESCE(held.held, 0) AS held,
             COALESCE(reserved.qty, 0) AS reserved, COALESCE(held.weight, product.weight) AS kg_per_bale
        FROM product LEFT JOIN held USING (item) LEFT JOIN reserved USING (item) ORDER BY product.item`)
  );
  return {
    items: rows.map((row) => ({
      item: row.item,
      name: row.name,
      category: row.category,
      stock: Number(row.stock),
      free: Math.max(0, Number(row.stock) - Number(row.held) - Number(row.reserved)),
      kgPerBale: row.kg_per_bale === null ? null : Number(row.kg_per_bale),
    })),
    identities: rows.map((row, index) => ({
      // Negative ids cannot meet a stock item id of the destinations.
      id: -(index + 1),
      companyId,
      code: row.item,
      aliases: row.code && row.code !== row.item ? [row.code] : [],
    })),
  };
}

export interface DestinationItem {
  id: number;
  company: ItemMarketCompany;
  code: string;
  name: string;
  uom: string;
  metrics: MhdPerformance;
}

export interface MatchIssue {
  company: string;
  code: string;
  name: string;
  issue: string;
}

export interface DestinationData {
  companies: ItemMarketCompany[];
  /** Factory article → destination company → its stock item. */
  matched: Map<string, Map<number, DestinationItem>>;
  issues: MatchIssue[];
}

/** ERP companies this user can open; the settings choose from this list and nothing else. */
export async function authorizedDestinations(userId: string, factoryCompanyId: number) {
  const accessible = [...(await getAccessibleCompanyIds(userId))].filter((id) => id !== factoryCompanyId);
  if (accessible.length === 0) return [];
  const result = await pool.query<{ id: number; name: string }>(
    "SELECT id, name FROM companies WHERE id = ANY($1::int[]) AND active = true AND COALESCE(company_type, 'erp') = 'erp' ORDER BY name",
    [accessible]
  );
  return result.rows.map((row) => ({ id: Number(row.id), name: row.name }));
}

/** Quantities in these units cannot be compared with bales; piece-type units (PCS, BAG, BALE) count bales. */
const WEIGHT_UNITS = new Set([
  "KG",
  "KGS",
  "KILO",
  "G",
  "GRAM",
  "TON",
  "TONS",
  "MT",
  "LB",
  "LBS",
  "L",
  "LTR",
  "M",
  "MTR",
]);

export async function loadDestinations(
  context: ReportContext,
  requested: number[],
  window: { from: string; to: string },
  identities: MhdIdentity[]
): Promise<DestinationData> {
  const allowed = new Set(
    (await authorizedDestinations(context.userId, context.companyId)).map((company) => company.id)
  );
  const ids = requested.filter((id) => allowed.has(id));
  if (ids.length < requested.length)
    warn(context, "companies_restricted", "Some selected companies are not available to you and were left out.");
  if (ids.length === 0) return { companies: [], matched: new Map(), issues: [] };
  const selection = await selectItemMarketCompanies(ids);
  if (!("selectedCompanies" in selection)) return { companies: [], matched: new Map(), issues: [] };
  const access: ItemMarketAnalysisContext = {
    activeCompanyId: context.companyId,
    userId: context.userId,
    activeRole: context.reader.role,
    session: context.reader.session,
    filters: { projection: "mhd", startDate: window.from, endDate: window.to },
    companyIds: ids,
    stockGroupNames: undefined,
  };
  const scope = createTenantDatabaseScope(context.companyId, ids, "authorized-companies");
  return runWithDatabaseScopeRuntimeContext(scope, async () => {
    const visible: ItemMarketCompany[] = [];
    const pairs: { company: number; location: number }[] = [];
    const transit = new Set<number>();
    for (const company of selection.selectedCompanies) {
      try {
        const locations = await reportLocations(access, company, transit);
        visible.push(company);
        pairs.push(...locations.map((location) => ({ company: company.id, location })));
      } catch (error) {
        if (!(error instanceof CompanyAccessError || error instanceof StockInSalesLocationAccessError)) throw error;
        warn(
          context,
          `company_${company.id}`,
          `${company.name} is left out: its sales and stock reports are not available to you.`
        );
      }
    }
    if (visible.length === 0) return { companies: [], matched: new Map(), issues: [] };
    const { rows } = await pool.query<MhdIdentity & { metrics: MhdPerformance }>(mhdIdentitySql, [
      pairs.map((pair) => pair.company),
      pairs.map((pair) => pair.location),
      window.from,
      window.to,
      [...transit],
    ]);
    const names = await pool.query<{ id: number; name: string; uom: string | null }>(
      "SELECT id, name, uom FROM stock_items WHERE id = ANY($1::int[]) AND company_id = ANY($2::int[])",
      [rows.map((row) => row.id), visible.map((company) => company.id)]
    );
    return joinMatches(context.companyId, visible, identities, rows, new Map(names.rows.map((row) => [row.id, row])));
  });
}

type FoundItem = MhdIdentity & { metrics: MhdPerformance };
type ItemNames = Map<number, { name: string; uom: string | null }>;

/** One factory article in one destination: the item to plan for, or why it cannot be planned. */
function matchOne(
  company: ItemMarketCompany,
  code: string,
  row: FoundItem | "conflict",
  names: ItemNames
): DestinationItem | MatchIssue {
  if (row === "conflict")
    return { company: company.name, code, name: "", issue: "Ambiguous: the code matches more than one item" };
  const { name = "", uom: unit } = names.get(row.id) ?? {};
  const uom = (unit ?? "").trim().toUpperCase();
  if (WEIGHT_UNITS.has(uom)) return { company: company.name, code: row.code, name, issue: `Unit is ${uom}, not bales` };
  return { id: row.id, company, code: row.code, name, uom, metrics: row.metrics };
}

function joinMatches(
  factoryId: number,
  companies: ItemMarketCompany[],
  identities: MhdIdentity[],
  rows: FoundItem[],
  names: ItemNames
): DestinationData {
  const { items } = matchMhdItems(
    factoryId,
    companies.map((company) => company.id),
    [...identities, ...rows]
  );
  const byId = new Map(rows.map((row) => [row.id, row]));
  const companyById = new Map(companies.map((company) => [company.id, company]));
  const pairs = identities.flatMap(({ id, code }) =>
    Object.entries(items[id] ?? {}).flatMap(([companyId, target]) => {
      const company = companyById.get(Number(companyId));
      const row = target === "conflict" ? target : byId.get(target);
      return company && row ? [{ company, code, row }] : [];
    })
  );
  const matched: DestinationData["matched"] = new Map();
  const issues: MatchIssue[] = [];
  for (const { company, code, row } of pairs) {
    const found = matchOne(company, code, row, names);
    if ("issue" in found) issues.push(found);
    else matched.set(code, (matched.get(code) ?? new Map<number, DestinationItem>()).set(company.id, found));
  }
  const used = new Set(pairs.map(({ row }) => (row === "conflict" ? null : row.id)));
  const unknown = rows.filter((row) => !used.has(row.id) && Number(row.metrics.sold) > 0);
  issues.push(
    ...unknown.map((row) => ({
      company: companyById.get(row.companyId)?.name ?? "",
      code: row.code,
      name: names.get(row.id)?.name ?? "",
      issue: "Sold there, but no factory article has this code",
    }))
  );
  return { companies, matched, issues };
}

type RequirementRow = { item: string; destination: string | null; open: string };

/** Expected bales of open orders that are not scanned yet, by order destination. */
export async function loadOpenRequirements(companyId: number): Promise<RequirementRow[]> {
  return resultRows<RequirementRow>(
    await db.execute(sql`
      WITH expected AS (
        SELECT l.order_id, l.article_code, SUM(l.expected_qty) AS qty FROM customer_order_expected_lines l
         WHERE l.company_id = ${companyId} GROUP BY 1, 2
      ), scanned AS (
        SELECT cob.order_id, COALESCE(NULLIF(cob.article_code, ''), b.article_code) AS article_code, COUNT(*) AS qty
          FROM customer_order_bales cob
          LEFT JOIN factory_bales b ON b.id = cob.bale_id AND b.company_id = ${companyId}
         WHERE cob.order_id IN (SELECT order_id FROM expected) GROUP BY 1, 2
      )
      SELECT e.article_code AS item, NULLIF(BTRIM(co.destination), '') AS destination,
             SUM(GREATEST(0, e.qty - COALESCE(s.qty, 0))) AS open
        FROM expected e JOIN customer_orders co ON co.id = e.order_id AND co.company_id = ${companyId}
         AND co.deleted_at IS NULL AND co.status IN ('DRAFT', 'LOADING', 'PENDING_VERIFICATION', 'VERIFIED')
        LEFT JOIN scanned s ON s.order_id = e.order_id AND s.article_code = e.article_code
       GROUP BY 1, 2`)
  ).filter((row) => Number(row.open) > 0);
}

/** The one destination whose name contains the order's destination; null when none or several do. */
export function destinationCompany(destination: string | null, companies: readonly ItemMarketCompany[]): number | null {
  const wanted = destination?.trim().toUpperCase();
  if (!wanted) return null;
  const exact = companies.filter((company) =>
    [company.name, company.code].some((name) => name.trim().toUpperCase() === wanted)
  );
  const matches =
    exact.length > 0
      ? exact
      : companies.filter((company) =>
          company.name
            .toUpperCase()
            .split(/[^A-Z0-9]+/)
            .includes(wanted)
        );
  return matches.length === 1 ? matches[0].id : null;
}
