/** Payments to a loan account settle its oldest charges first, and vessel details never overwrite a person's choice. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { autoReallocateLoansAccounts } from "../server/lib/transporterAllocation";
import { saveVesselMapping } from "../server/services/ais/vesselMapping";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

afterEach(() => vi.unstubAllEnvs());

describe("loan account allocation", () => {
  it("matches payments to the oldest charges and rebuilds the match after a change", async () => {
    await withFactoryWorld(async ({ companyId, one, q, tag }) => {
      const insert = rowInserter(one);
      const account = (type: string, code: string) =>
        insert("ledger_accounts", { company_id: companyId, code: tag + code, name: code, account_type: type });
      const loan = await account("Loans", "TR");
      const bank = await account("Bank", "BK");
      const entry = async (date: string, debit: number, credit: number, extra: Record<string, unknown> = {}) => {
        const voucher = await insert("vouchers", {
          company_id: companyId,
          voucher_number: `${tag}-${date}-${debit}-${credit}`,
          voucher_type: "Journal",
          voucher_date: date,
          total_amount: debit + credit,
          ...extra,
        });
        await insert("voucher_entries", {
          voucher_id: voucher,
          ledger_account_id: bank,
          debit_amount: credit,
          credit_amount: debit,
        });
        return insert("voucher_entries", {
          voucher_id: voucher,
          ledger_account_id: loan,
          debit_amount: debit,
          credit_amount: credit,
        });
      };
      const matches = () =>
        q(
          `SELECT debit_entry_id AS payment, credit_entry_id AS charge, allocated_amount::float8 AS amount
             FROM transporter_payment_allocations WHERE company_id=$1 ORDER BY id`,
          [companyId]
        );
      await autoReallocateLoansAccounts(companyId, [loan]);
      expect(await matches()).toEqual([]);

      const second = await entry("2026-03-02", 0, 50);
      const first = await entry("2026-03-01", 0, 30);
      await entry("2026-02-01", 0, 999, { optional: true });
      const payment = await entry("2026-03-05", 45, 0);
      await autoReallocateLoansAccounts(companyId, [loan, loan, bank, null, undefined, -1]);
      expect(await matches()).toEqual([
        { payment, charge: first, amount: 30 },
        { payment, charge: second, amount: 15 },
      ]);
      const later = await entry("2026-03-06", 100, 0);
      await autoReallocateLoansAccounts(companyId, [loan]);
      expect(await matches()).toEqual([
        { payment, charge: first, amount: 30 },
        { payment, charge: second, amount: 15 },
        { payment: later, charge: second, amount: 35 },
      ]);
    });
  });
});

describe("the vessel of a factory container", () => {
  it("keeps valid identifiers only, protects a manual choice and shows the estimated arrival", async () => {
    await withFactoryWorld(async ({ companyId, one, q, tag, agent }) => {
      const insert = rowInserter(one);
      const container = await insert("factory_containers", {
        company_id: companyId,
        container_number: `${tag.slice(0, 4)}1234567`,
        destination: "Port-Kinshasa ",
      });
      const seen = await saveVesselMapping(container, {
        name: "  MSC AURORA ",
        imo: "IMO 9811000",
        mmsi: "12",
        source: "parcelsapp",
        confidence: "probable",
      });
      expect(seen).toMatchObject({ companyId, vesselName: "MSC AURORA", imo: "9811000", mmsi: null });
      const chosen = await saveVesselMapping(container, {
        name: "MSC BOREAL",
        imo: "98",
        mmsi: "255806000",
        source: "user",
        confidence: "manual",
      });
      expect(chosen).toMatchObject({ id: seen?.id, vesselName: "MSC BOREAL", imo: null, mmsi: "255806000" });
      const ignored = await saveVesselMapping(container, {
        name: "OTHER",
        source: "parcelsapp",
        confidence: "verified",
      });
      expect(ignored).toMatchObject({ vesselName: "MSC BOREAL", mappingConfidence: "manual" });
      expect(await saveVesselMapping(2147483000, { source: "user", confidence: "manual" })).toBeNull();

      await q(
        `UPDATE factory_container_vessel_tracking SET latitude=0, longitude=0, speed_knots=10, last_position_at=now()
          WHERE container_id=$1`,
        [container]
      );
      const position = async (coordinates: string | undefined) => {
        vi.stubEnv("AISSTREAM_DESTINATION_COORDINATES", coordinates);
        const res = await agent.get(`/api/factory/containers/${container}/ais-position`);
        expect(res.status, res.text).toBe(200);
        return res.body.calculatedEta;
      };
      const ports = { "port kinshasa": { latitude: 0, longitude: 1 }, broken: { latitude: 100, longitude: 1 } };
      expect(await position(JSON.stringify(ports))).toMatchObject({ destination: "port kinshasa" });
      expect(await position("{")).toMatchObject({ destination: null });
      expect(await position(undefined)).toMatchObject({ destination: null });
    });
  });
});
