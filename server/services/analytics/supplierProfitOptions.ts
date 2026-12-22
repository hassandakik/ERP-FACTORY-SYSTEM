import { pool } from "../../db";

/** The suppliers with containers and the stock groups a company can choose in the supplier profit report. */
export async function loadSupplierProfitOptions(companyId: number) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    await client.query("SELECT set_config('app.current_company_id', $1, true)", [String(companyId)]);
    const suppliers = await client.query(
      `
        SELECT DISTINCT s.id, s.legal_name AS name, s.stock_group_id
        FROM suppliers s JOIN containers c ON c.supplier_id = s.id
        WHERE c.company_id = $1 AND s.deleted_at IS NULL
        ORDER BY name, s.id
      `,
      [companyId]
    );
    const groups = await client.query(
      `
        SELECT id, name FROM stock_groups
        WHERE company_id = $1 AND deleted_at IS NULL ORDER BY name, id
      `,
      [companyId]
    );
    await client.query("ROLLBACK");
    return { suppliers: suppliers.rows, groups: groups.rows };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
