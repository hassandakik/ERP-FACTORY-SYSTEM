import { spawn, execFileSync } from "node:child_process";
import bcrypt from "bcryptjs";
import pg from "pg";

const connectionString = process.env.DATABASE_URL;
const database = new URL(connectionString ?? "");
if (
  process.env.OFFLINE_PILOT_ISOLATED !== "1" ||
  !process.env.RENDER_SERVICE_NAME?.startsWith("hmd-offline-pilot-dec10") ||
  database.pathname !== "/hmd_offline_pilot_dec10" ||
  database.username !== "offline_pilot"
) {
  throw new Error("Refusing to migrate or seed a database outside the isolated offline pilot");
}
execFileSync(process.execPath, ["scripts/db/migrate.mjs", "deploy"], { stdio: "inherit" });

const password = process.env.OFFLINE_PILOT_CASHIER_PASSWORD;
if (password) {
  if (password.length < 24) throw new Error("Pilot cashier password must have at least 24 characters");
  const db = new pg.Client({
    connectionString,
    ssl: false,
  });
  await db.connect();
  try {
    await db.query("BEGIN");
    const { rows: companyRows } = await db.query("SELECT id, code FROM companies");
    if (companyRows.some((r) => r.code !== "DOT-OFFLINE-PILOT")) {
      throw new Error("Refusing to seed a database with any other company");
    }
    if (!companyRows.length) {
      const [{ id: company }] = (
        await db.query(`INSERT INTO companies(code,name,company_type,base_currency,active)
          VALUES ('DOT-OFFLINE-PILOT','Offline Pilot (Synthetic)','erp','USD',true) RETURNING id`)
      ).rows;
      await db.query("SELECT set_config('app.current_company_id',$1,true)", [String(company)]);
      const [{ id: location }] = (
        await db.query("INSERT INTO locations(company_id,code,name,active) VALUES ($1,'PILOT-TILL','Pilot Till',true) RETURNING id", [company])
      ).rows;
      const [{ id: group }] = (
        await db.query("INSERT INTO stock_groups(company_id,code,name,active) VALUES ($1,'PILOT-GRP','Pilot Items',true) RETURNING id", [company])
      ).rows;
      const [{ id: item }] = (
        await db.query(`INSERT INTO stock_items(company_id,code,name,stock_group_id,uom,selling_price,active)
          VALUES ($1,'PILOT-ITEM','Offline Test Item',$2,'PCS','25.00',true) RETURNING id`, [company, group])
      ).rows;
      await db.query(`INSERT INTO inventory(company_id,location_id,stock_item_id,quantity,average_rate,total_value)
        VALUES ($1,$2,$3,'100.000','10.00','1000.00')`, [company, location, item]);
      const accounts = (
        await db.query(`INSERT INTO ledger_accounts(company_id,code,name,account_type,sub_type,opening_balance,opening_balance_side)
          VALUES ($1,'PILOT-CASH','Pilot Cash','Cash','Cash','0','Dr'),
          ($1,'PILOT-SALES','Pilot Sales','Income','Sales','0','Cr') RETURNING id,code`, [company])
      ).rows;
      const cash = accounts.find((a) => a.code === "PILOT-CASH").id;
      const [{ id: user }] = (
        await db.query("INSERT INTO users(username,password,active) VALUES ('offlinepilotpos',$1,true) RETURNING id", [await bcrypt.hash(password, 12)])
      ).rows;
      await db.query(`INSERT INTO user_company_roles(user_id,company_id,role,assigned_location_id,cash_account_id,pos_station)
        VALUES ($1,$2,'POS',$3,$4,1)`, [user, company, location, cash]);
      await db.query("INSERT INTO user_locations(user_id,company_id,location_id) VALUES ($1,$2,$3)", [user, company, location]);
      await db.query(`INSERT INTO user_location_cash_accounts(user_id,company_id,location_id,cash_account_id,pos_station)
        VALUES ($1,$2,$3,$4,1)`, [user, company, location, cash]);
    }
    await db.query("COMMIT");
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {
    await db.end();
  }
}

const child = spawn(
  process.execPath,
  ["--expose-gc", "--import", "./server/startupPreload.mjs", "--import", "./server/runtimeMemoryGuard.mjs", "dist/index.js"],
  { stdio: "inherit", env: { ...process.env, NODE_OPTIONS: "--max-old-space-size=340" } },
);
for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => child.kill(signal));
child.on("error", () => process.exit(1));
child.on("exit", (code) => process.exit(code ?? 1));
