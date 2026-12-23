import { randomUUID } from "node:crypto";
import { it, expect } from "vitest";
import { one } from "../server/services/hmdConnector/moduleSupport";
import { fixture, accounts, insert, reason, date } from "./hmdModuleFixture";
export function rentalScenarios() {
  it("keeps local contract notes independent of due balances and scheduled payments", () =>
    fixture("properties", async (db, c, _user, call) => {
      const unitId = await insert(
        db,
        "insert into property_units(company_id,unit_type,location_group,unit_number) values($1,'Shop','A','42')",
        [c]
      );
      const contractId = await insert(
        db,
        "insert into property_contracts(company_id,unit_id,tenant_name,start_date,rental_amount) values($1,$2,'Tenant',$3,200)",
        [c, unitId, date]
      );
      expect(await call("rental_unit", { unitId, asOf: "2026-11-30" })).toMatchObject({ expected: "0.00" });
      expect(await call("rental_unit", { unitId, asOf: "2027-01-01" })).toMatchObject({ expected: "400.00" });
      const ledger = await insert(
        db,
        "insert into property_monthly_ledger(company_id,contract_id,unit_id,year,month,expected_amount) values($1,$2,$3,2026,12,200)",
        [c, contractId, unitId]
      );
      const account = await insert(
        db,
        "insert into ledger_accounts(company_id,code,name,account_type) values($1,'C','Cash','Cash')",
        [c]
      );
      const paymentId = await insert(
        db,
        "insert into property_payments(company_id,contract_id,unit_id,ledger_row_id,cash_account_id,amount,payment_date,for_year,for_month,posting_status) values($1,$2,$3,$4,$5,50,$6,2026,12,'SCHEDULED')",
        [c, contractId, unitId, ledger, account, date]
      );
      expect((await call("rental_payment", { paymentId })).status).toBe("SCHEDULED");
      const unit = await call("rental_unit", { unitId, asOf: date });
      await call("rental_note", { contractId, expectedRevision: unit.revision, notes: "Checked" });
      expect(await call("rental_unit", { unitId, asOf: date })).toMatchObject({
        notes: "Checked",
        expected: "200.00",
        outstanding: "200.00",
        scheduled: "50.00",
      });
      const historical = await insert(
        db,
        "insert into property_payments(company_id,contract_id,unit_id,ledger_row_id,amount,payment_date,for_year,for_month,posting_status) values($1,$2,$3,$4,35,$5,2026,12,'HISTORICAL')",
        [c, contractId, unitId, ledger, date]
      );
      // Accountless history informs outstanding rent but cannot authorize a cash operation.
      const carried = await call("rental_payment", { paymentId: historical });
      expect(carried).toMatchObject({ status: "HISTORICAL", amount: "35.00" });
      expect(carried).not.toHaveProperty("accountId");
      expect(carried).not.toHaveProperty("voucherId");
      await expect(call("rental_reverse.preview", { paymentId: historical, reason })).rejects.toThrow();
      await db.query("update property_payments set posting_status='VOID' where id=$1 and company_id=$2", [
        paymentId,
        c,
      ]);
      expect(await call("rental_unit", { unitId, asOf: date })).toMatchObject({
        scheduled: "0.00",
        postedPaid: "35.00",
        outstanding: "165.00",
      });
      await expect(call("rental_payment", { paymentId })).rejects.toThrow();
    }));
  it("receives and retires one local landlord receipt through the group services", () =>
    fixture("properties", async (db, c, _user, call, post) => {
      const { cash, today } = await accounts(db, c);
      await db.query(
        "insert into ledger_accounts(company_id,code,name,account_type) values($1,'RENT-INC','Rental Income - Properties','Income')",
        [c]
      );
      const unitId = await insert(
        db,
        "insert into property_units(company_id,unit_type,location_group,unit_number) values($1,'Shop','A','42')",
        [c]
      );
      const contractId = await insert(
        db,
        "insert into property_contracts(company_id,unit_id,tenant_name,start_date,rental_amount) values($1,$2,'Tenant',date_trunc('month',current_date),200)",
        [c, unitId]
      );
      const ledgerRowId = await insert(
        db,
        "insert into property_monthly_ledger(company_id,contract_id,unit_id,year,month,expected_amount) values($1,$2,$3,extract(year from current_date),extract(month from current_date),200)",
        [c, contractId, unitId]
      );
      const unit = () => call("rental_unit", { unitId, asOf: today });
      await post("rental_receive", {
        contractId,
        unitId,
        ledgerRowId,
        accountId: cash,
        paymentDate: today,
        expectedRevision: (await unit()).revision,
        clientReference: "rent1",
        currency: "USD",
        amount: "50.00",
        reason,
      });
      expect((await unit()).outstanding).toBe("150.00");
      const paymentId = (await one<{ id: number }>(db, "select id from property_payments where company_id=$1", [c])).id;
      await post("rental_reverse", {
        paymentId,
        expectedRevision: (await call("rental_payment", { paymentId })).revision,
        reason,
      });
      expect((await unit()).outstanding).toBe("200.00");
      await post("rental_receive", {
        contractId,
        unitId,
        ledgerRowId,
        accountId: cash,
        paymentDate: today,
        expectedRevision: (await unit()).revision,
        clientReference: "rentAdvance",
        currency: "USD",
        amount: "450.00",
        allocateMonths: true,
        reason,
      });
      expect(
        (
          await db.query(
            "select amount::numeric(14,2)::text as value from property_payments where company_id=$1 and contract_id=$2 order by for_year,for_month",
            [c, contractId]
          )
        ).rows.map((x) => x.value)
      ).toEqual(["200.00", "200.00", "50.00"]);
      const linked = await insert(
        db,
        "insert into companies(name,code,company_type,base_currency) values('Linked',$1,'erp','USD')",
        [randomUUID()]
      );
      await db.query("update property_contracts set linked_company_id=$1 where company_id=$2 and id=$3", [
        linked,
        c,
        contractId,
      ]);
      await db.query(
        "insert into inter_company_transfers(transfer_type,from_company_id,to_company_id,transfer_date,amount,from_ledger_account_id,to_ledger_account_id,source_payment_id) select 'Cash',$1,$2,current_date,amount,$3,$4,id from property_payments where company_id=$1 and contract_id=$5 order by id limit 1",
        [
          c,
          linked,
          cash,
          await insert(
            db,
            "insert into ledger_accounts(company_id,code,name,account_type) values($1,'CASH','Cash','Cash')",
            [linked]
          ),
          contractId,
        ]
      );
      expect(await call("rental_position", { contractId })).toMatchObject({
        linked: true,
        allocations: expect.arrayContaining([expect.objectContaining({ transferred: true })]),
      });
      const local = await unit();
      expect(local).toMatchObject({
        companyId: c,
        unitId,
        contractId,
        expected: "200.00",
        postedPaid: "450.00",
        outstanding: "-250.00",
      });
      expect(local).not.toHaveProperty("linkedCompanyId");
      const transferred = await one<{ id: number }>(
        db,
        "select source_payment_id id from inter_company_transfers where from_company_id=$1 and to_company_id=$2",
        [c, linked]
      );
      const receipt = await call("rental_payment", { paymentId: transferred.id });
      expect(receipt).toMatchObject({
        companyId: c,
        contractId,
        unitId,
        accountId: cash,
        status: "POSTED",
        amount: "200.00",
      });
      expect(receipt).not.toHaveProperty("linkedCompanyId");
      await expect(
        call("rental_reverse.preview", { paymentId: transferred.id, expectedRevision: receipt.revision, reason })
      ).rejects.toThrow();
      await expect(
        call("rental_receive.preview", {
          contractId,
          unitId,
          ledgerRowId,
          accountId: cash,
          paymentDate: today,
          expectedRevision: local.revision,
          clientReference: "linked",
          currency: "USD",
          amount: "1.00",
          reason,
        })
      ).rejects.toThrow();
      await call("rental_note", { contractId, expectedRevision: local.revision, notes: "Local reminder" });
      expect(await unit()).toMatchObject({
        companyId: c,
        notes: "Local reminder",
        postedPaid: "450.00",
        outstanding: "-250.00",
      });
      expect(await call("rental_payment", { paymentId: transferred.id })).toEqual(receipt);
      await expect(
        call("rental_note", { contractId, expectedRevision: local.revision, notes: "Stale" })
      ).rejects.toThrow();
      await db.query("update property_contracts set currency='EUR' where company_id=$1 and id=$2", [c, contractId]);
      await expect(unit()).rejects.toThrow();
      await expect(call("rental_payment", { paymentId: transferred.id })).rejects.toThrow();
    }));

  it("keeps a guarantee out of monthly rent and prevents duplicate receipt", () =>
    fixture("properties", async (db, c, _user, call, post) => {
      const unitId = await insert(
        db,
        "insert into property_units(company_id,unit_type,location_group,unit_number) values($1,'Shop','A','43')",
        [c]
      );
      const contractId = await insert(
        db,
        "insert into property_contracts(company_id,unit_id,tenant_name,start_date,rental_amount,guarantee_amount) values($1,$2,'Sample','2025-01-01',200,900)",
        [c, unitId]
      );
      const accountId = await insert(
        db,
        "insert into ledger_accounts(company_id,code,name,account_type) values($1,'C','Cash','Cash')",
        [c]
      );
      await db.query(
        "insert into ledger_accounts(company_id,code,name,account_type) values($1,'TENANT-DEP','Tenant Deposits','Liability')",
        [c]
      );
      const read = () => call("rental_position", { contractId });
      const before = await read();
      const input = {
        unitId,
        contractId,
        accountId,
        paymentDate: "2025-01-01",
        expectedRevision: before.revision,
        clientReference: "deposit1",
        currency: "USD",
        amount: "900.00",
        reason,
      };
      await post("guarantee_receive", input);
      const after = await read();
      expect(after).toMatchObject({ postedGuarantee: "900.00", allocations: [{ amount: "900.00", guarantee: true }] });
      expect((await call("rental_unit", { unitId, asOf: date })).postedPaid).toBe("0.00");
      expect(
        (
          await call("guarantee_receive.preview", {
            ...input,
            clientReference: "deposit2",
            expectedRevision: after.revision,
          })
        ).status
      ).toBe("blocked");
    }));
}
