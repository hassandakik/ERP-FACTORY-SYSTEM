import { requireRole } from "../../../auth";
import { emptyBody, emptyQuery, type RequestSchemas } from "../../../lib/validateRequest";
import {
  customerOrders,
  customerOrderLines,
  customerOrderBales,
  customerOrderCharges,
  voucherEntries,
  factoryDailyKpiSnapshots,
  factorySupplierScoreSnapshots,
  factoryBaleCostSnapshots,
  factoryContainerProfitSnapshots,
} from "@shared/schema";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import { companyImportRoutesStep } from "../../../routes/factory/docs-users/companyImportRoutesStep";
import { importCompanyMasterDataTx } from "../../../routes/factory/docs-users/importCompanyMasterDataTx";

export type DynamicTable = PgTable & { id: PgColumn };
export type ImportRow = Record<string, unknown> & { id?: number };
export type CompanyExportPayload = { sourceCompanyId: number; tables: Record<string, ImportRow[]> };

/** Reads multer's error code and message without assuming the error's shape. */
export function readUploadError(err: unknown): { code: unknown; message: unknown } {
  if (typeof err !== "object" || err === null) return { code: undefined, message: undefined };
  return { code: "code" in err ? err.code : undefined, message: err instanceof Error ? err.message : undefined };
}

/** Phase 19 C (F7/DI10): Admin/Owner (Developer passes); the import was sign-in only. */
export const adminOrOwner = requireRole("Admin", "Owner");

/**
 * Multipart upload parsed by multer inside the handler, after this check: the
 * JSON body parser leaves req.body unset here, and no form fields are read.
 */
export const companyImportInput = { query: emptyQuery, body: emptyBody } satisfies RequestSchemas;

type CompanyImportContext = Extract<Awaited<ReturnType<typeof companyImportRoutesStep>>, { done: false }>;
type InsertAndMap = Awaited<ReturnType<typeof importCompanyMasterDataTx>>["insertAndMap"];
type ImportTablesInput = { t: CompanyImportContext["t"]; insertAndMap: InsertAndMap };

export async function importCustomerOrderTables({ t, insertAndMap }: ImportTablesInput) {
  if (t.customer_orders?.length) {
    await insertAndMap(
      "customer_orders",
      customerOrders,
      t.customer_orders,
      {
        customerId: "customers",
        proformaIdUsed: "customer_proformas",
        locationId: "locations",
      },
      { nullifyFields: ["verifiedByUserId"] }
    );
  }

  if (t.customer_order_lines?.length) {
    await insertAndMap(
      "customer_order_lines",
      customerOrderLines,
      t.customer_order_lines,
      {
        orderId: "customer_orders",
      },
      { hasCompanyId: false }
    );
  }

  if (t.customer_order_bales?.length) {
    await insertAndMap(
      "customer_order_bales",
      customerOrderBales,
      t.customer_order_bales,
      {
        orderId: "customer_orders",
        baleId: "factory_bales",
        locationId: "locations",
      },
      { hasCompanyId: false }
    );
  }

  if (t.customer_order_charges?.length) {
    await insertAndMap(
      "customer_order_charges",
      customerOrderCharges,
      t.customer_order_charges,
      {
        orderId: "customer_orders",
      },
      { hasCompanyId: false }
    );
  }
}

export async function importVoucherEntriesAndSnapshots({ t, insertAndMap }: ImportTablesInput) {
  if (t.voucher_entries?.length) {
    await insertAndMap(
      "voucher_entries",
      voucherEntries,
      t.voucher_entries,
      {
        voucherId: "vouchers",
        ledgerAccountId: "ledger_accounts",
        bankAccountId: "bank_accounts",
      },
      { hasCompanyId: false, nullifyFields: ["supplierId", "employeeId", "fixedAssetId"] }
    );
  }

  if (t.factory_daily_kpi_snapshots?.length) {
    await insertAndMap("factory_daily_kpi_snapshots", factoryDailyKpiSnapshots, t.factory_daily_kpi_snapshots, {
      topWorkerId: "factory_workers",
    });
  }

  if (t.factory_supplier_score_snapshots?.length) {
    await insertAndMap(
      "factory_supplier_score_snapshots",
      factorySupplierScoreSnapshots,
      t.factory_supplier_score_snapshots,
      {
        supplierId: "factory_suppliers",
      }
    );
  }

  if (t.factory_bale_cost_snapshots?.length) {
    await insertAndMap("factory_bale_cost_snapshots", factoryBaleCostSnapshots, t.factory_bale_cost_snapshots, {
      baleId: "factory_bales",
    });
  }

  if (t.factory_container_profit_snapshots?.length) {
    await insertAndMap(
      "factory_container_profit_snapshots",
      factoryContainerProfitSnapshots,
      t.factory_container_profit_snapshots,
      {
        containerId: "factory_containers",
      }
    );
  }
}
