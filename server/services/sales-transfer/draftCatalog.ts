import type { PoolClient } from "pg";
import type { Catalog, Choice, Stock } from "../../../shared/salesTransferDraft";

export type DraftScope = {
  userId: string;
  source: number;
  locationId: number | null;
  companies: number[];
  privileged: boolean;
  canReview?: boolean;
  costs: boolean;
  canExport: boolean;
};
export class DraftError extends Error {}

export async function inventoryRows(tx: PoolClient, scope: DraftScope, locations: number[] | null = null) {
  const result = await tx.query<Stock>(
    `
    SELECT i.location_id AS "locationId",i.stock_item_id AS "itemId",s.code,s.name,
      i.quantity::text AS available,i.total_value::text AS value, i.average_rate::text AS "storedRate",
      (NOT s.active OR s.deleted_at IS NOT NULL OR i.total_value<=0 OR i.total_value='NaN'
        OR i.quantity='NaN' OR i.quantity<=0) AS blocked,
      coalesce(a.codes,ARRAY[]::text[]) AS aliases
    FROM inventory i
    JOIN locations l ON l.id=i.location_id AND l.company_id=i.company_id
    JOIN stock_items s ON s.id=i.stock_item_id AND s.company_id=i.company_id
    LEFT JOIN (SELECT stock_item_id,array_agg(alias_code) AS codes FROM stock_item_code_aliases
      WHERE company_id=$1 GROUP BY stock_item_id) a ON a.stock_item_id=i.stock_item_id
    WHERE i.company_id=$1 AND l.active AND l.deleted_at IS NULL
      AND ($2::int IS NULL OR i.location_id=$2) AND ($3::int[] IS NULL OR i.location_id=ANY($3))
      AND (i.quantity<>0 OR i.total_value<>0)
    ORDER BY i.location_id,i.stock_item_id`,
    [scope.source, scope.locationId, locations],
  );
  return result.rows;
}

export async function draftOptions(tx: PoolClient, scope: DraftScope) {
  const { source, companies, locationId } = scope;
  const {
    rows: [company],
  } = await tx.query<{ currency: string }>(
    `
    SELECT base_currency AS currency FROM companies WHERE id=$1 AND active AND company_type='erp'`,
    [source],
  );
  if (!company || !companies.includes(source)) throw new DraftError("Select an accessible ERP company.");
  const routes = await tx.query<Choice & { kind: string }>(
    `
    SELECT id,name,company_type AS kind FROM companies WHERE active AND id<>$1
      AND id=ANY($2::int[]) AND company_type IN ('erp','properties') ORDER BY name,id`,
    [source, companies],
  );
  const suppliers = await tx.query<Choice>(
    `
    SELECT id,concat(code,' · ',legal_name) AS name FROM suppliers
    WHERE company_id=$1 AND active AND deleted_at IS NULL ORDER BY legal_name,id`,
    [source],
  );
  const locations = await tx.query<Choice>(
    `
    SELECT id,name FROM locations WHERE company_id=$1 AND active AND deleted_at IS NULL
      AND ($2::int IS NULL OR id=$2) ORDER BY name,id`,
    [source, locationId],
  );
  return {
    source,
    canReview: scope.canReview === true && scope.costs,
    currency: company.currency,
    costs: scope.costs,
    canExport: scope.canExport,
    suppliers: suppliers.rows,
    locations: locations.rows,
    destinations: routes.rows.filter((r) => r.kind === "erp"),
    properties: routes.rows.filter((r) => r.kind === "properties"),
  };
}

export async function draftCatalog(tx: PoolClient, scope: DraftScope): Promise<Catalog> {
  const options = await draftOptions(tx, scope);
  if (options.canReview) {
    const { rows } = await tx.query<{ company: number }>(
      `SELECT company_id AS company FROM user_company_roles
    WHERE user_id=$1 AND company_id=ANY($2::int[]) AND role IN ('Admin','Owner') AND assigned_location_id IS NULL`,
      [scope.userId, options.properties.map((p) => p.id)],
    );
    const ids = rows.map((r) => r.company);
    await tx.query("SELECT set_config('app.authorized_company_ids',$1,true)", [ids.join(",")]);
    const partners = await tx.query<Choice & { company: number }>(
      `SELECT id,company_id AS company,concat(code,' · ',legal_name) AS name
      FROM suppliers WHERE company_id=ANY($1::int[]) AND active AND deleted_at IS NULL ORDER BY legal_name,id`,
      [ids],
    );
    if (scope.locationId === null) {
      const posted = await tx.query<import("@shared/salesTransferDraft").PostedTransfer>(
        `
      SELECT o.id,o.order_number AS number,r.version,r.effective_date::text AS date,r.goods_value::text AS goods,
       (r.goods_value+coalesce((SELECT sum(amount) FROM sales_transfer_charges WHERE order_id=o.id AND version=r.version),0))::text AS total,
       d.name AS destination,r.state='destination_otw' AS resold,
       (r.state='received' OR b.status<>'OTW' OR b.offload_date IS NOT NULL OR p.status<>'Open'
        OR (r.state='destination_otw' AND (t.id IS NULL OR t.version<>1 OR t.state<>'active'
          OR EXISTS(SELECT FROM intercompany_destination_receipts WHERE trade_id=t.id)))) AS blocked
      FROM sales_transfer_orders o JOIN LATERAL (SELECT * FROM sales_transfer_revisions WHERE order_id=o.id ORDER BY version DESC LIMIT 1) r ON true
      JOIN companies d ON d.id=o.destination_company_id
      JOIN sales_transfer_links l ON l.order_id=o.id AND l.stage='properties' AND l.po_id IS NOT NULL
      JOIN purchase_orders p ON p.id=l.po_id AND p.company_id=o.properties_company_id
      JOIN containers b ON b.id=p.container_id AND b.company_id=p.company_id
      LEFT JOIN sales_transfer_links a ON a.order_id=o.id AND a.trade_id IS NOT NULL
      LEFT JOIN intercompany_trades t ON t.id=a.trade_id
      WHERE o.source_company_id=$1 AND o.properties_company_id=ANY($2::int[]) AND d.id=ANY($3::int[])
      AND r.state IN ('properties_otw','destination_otw','received') ORDER BY r.recorded_at DESC,o.id`,
        [scope.source, ids, scope.companies],
      );
      Object.assign(options, { posted: posted.rows });
    }
    Object.assign(options, { poSuppliers: partners.rows, payees: await payees(tx, scope.source) });
  }
  const { rows: drafts } = await tx.query<Catalog["drafts"][number]>(
    `
    SELECT o.id,o.order_number AS number,o.entire_location_id AS entire,
      o.properties_company_id AS properties,o.destination_company_id AS destination,
      CASE WHEN $6 THEN r.goods_value::text END AS "savedValue",
      r.version,r.supplier_id AS supplier,r.effective_date::text AS date,r.reason AS note,
      (SELECT jsonb_agg(jsonb_build_object('locationId',l.location_id,'itemId',l.stock_item_id,
        'quantity',l.quantity::text) ORDER BY l.location_id,l.stock_item_id)
        FROM sales_transfer_lines l WHERE l.order_id=o.id AND l.version=r.version) AS lines
    FROM sales_transfer_orders o JOIN LATERAL (
      SELECT * FROM sales_transfer_revisions WHERE order_id=o.id ORDER BY version DESC LIMIT 1
    ) r ON true JOIN sales_transfer_revisions first_save ON first_save.order_id=o.id AND first_save.version=1
    WHERE o.source_company_id=$1 AND r.state='draft' AND ($2 OR first_save.actor_id=$3)
      AND o.properties_company_id=ANY($4::int[]) AND o.destination_company_id=ANY($4::int[])
      AND ($5::int IS NULL OR NOT EXISTS (SELECT FROM sales_transfer_lines l
          WHERE l.order_id=o.id AND l.version=r.version AND l.location_id<>$5))
    ORDER BY r.recorded_at DESC,o.id`,
    [scope.source, scope.privileged, scope.userId, scope.companies, scope.locationId, options.canReview],
  );
  const inventory = await inventoryRows(tx, scope);
  if (!scope.costs)
    for (const row of inventory) {
      row.value = null;
      row.storedRate = null;
    }
  return { ...options, drafts, inventory };
}

export async function payees(db: PoolClient, company: number, ids?: number[]) {
  return (
    await db.query<{ id: number; name: string }>(
      `SELECT a.id,concat(a.code,' · ',a.name) AS name FROM ledger_accounts a
 WHERE a.company_id=$1 AND a.active AND a.deleted_at IS NULL AND NOT coalesce(a.is_hidden,false)
 AND a.account_type IN ('Liability','Loans','Accounts Payable','Duty Agent','Transporter Agent')
 AND NOT EXISTS (SELECT FROM ledger_accounts child WHERE child.parent_id=a.id AND child.deleted_at IS NULL)
 AND ($2::int[] IS NULL OR a.id=ANY($2::int[]))
 ORDER BY a.name,a.id ${ids ? "FOR SHARE OF a" : ""}`,
      [company, ids ?? null],
    )
  ).rows;
}
