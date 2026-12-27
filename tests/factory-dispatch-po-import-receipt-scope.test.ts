/**
 * Reserving a Factory dispatch PO import receipt (the reviewed company-scope
 * exception): duplicates are checked per ERP company for the receipt and the
 * purchase order, but a container number already used by any company blocks
 * the import, because container numbers are globally unique. In a rolled-back
 * pool.
 */
import { describe, expect, it } from "vitest";
import { reserveFactoryTripPoReceipt } from "../server/services/import/factoryDispatchPoImportReceipt";
import { withRolledBackPool } from "./helpers/routedPoolClient";

describe("Factory dispatch PO import receipt reservation", () => {
  it("blocks a container number used by another company and reserves a new trip for this one", () =>
    withRolledBackPool(async (client) => {
      const tag = `FDR${process.pid}${Date.now().toString(36)}`.toUpperCase().slice(0, 16);
      const company = async (suffix: string) =>
        (
          await client.query(
            `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1::varchar, $1::text, 'erp', 'USD') RETURNING id`,
            [`${tag}${suffix}`]
          )
        ).rows[0].id as number;
      const erp = await company("E");
      const other = await company("O");
      const supplier = (
        await client.query(
          `INSERT INTO suppliers (company_id, code, legal_name, email) VALUES ($1, $2, 'Factory', '') RETURNING id`,
          [erp, `${tag}S`]
        )
      ).rows[0].id as number;
      // Factory ids unique to this run; receipt numbers are canonical FD-/FDPO- ids.
      const factoryCompanyId = 900000 + (process.pid % 90000);
      const factoryOrderId = Date.now() % 1_000_000_000;
      const containerFor = (dispatch: number) => `FD-${factoryCompanyId}-${factoryOrderId}-${dispatch}`;
      await client.query(
        `INSERT INTO containers (company_id, container_number, import_date, supplier_id, status)
         VALUES ($1, $2, '2026-06-01', $3, 'OTW')`,
        [other, containerFor(1), supplier]
      );
      const scope = (dispatch: number) => ({
        companyId: erp,
        supplierId: supplier,
        supplierCode: `${tag}S`,
        identity: {
          factoryCompanyId,
          factoryOrderId,
          factoryDispatchId: dispatch,
          containerNumber: containerFor(dispatch),
          poNumber: `FDPO-${factoryCompanyId}-${factoryOrderId}-${dispatch}`,
        },
        fileHash: `hash-${dispatch}`,
        amount: "100.00",
        fileName: "trip.xlsx",
        userId: "1",
      });

      await expect(reserveFactoryTripPoReceipt(scope(1), "1".repeat(64))).rejects.toMatchObject({
        code: "FD_PO_CONTAINER_ALREADY_EXISTS",
      });

      const id = await reserveFactoryTripPoReceipt(scope(2), "2".repeat(64));
      const [receipt] = (
        await client.query(
          `SELECT erp_company_id, container_number, status FROM factory_dispatch_erp_po_receipts WHERE id = $1`,
          [id]
        )
      ).rows;
      expect(receipt).toEqual({ erp_company_id: erp, container_number: containerFor(2), status: "PENDING_REVIEW" });
      await expect(reserveFactoryTripPoReceipt(scope(2), "2".repeat(64))).rejects.toMatchObject({
        code: "FD_PO_DUPLICATE",
      });
    }));
});
