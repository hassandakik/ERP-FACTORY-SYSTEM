import { describe, expect, it } from "vitest";
import { withRolledBackPool } from "./helpers/routedPoolClient";
import {
  addEmployeeToGroup,
  deleteEmployeeGroup,
  getEmployeeGroupById,
  getEmployeeGroupMembers,
  removeEmployeeFromGroup,
  updateEmployeeGroup,
} from "../server/storage/employees";

describe("payroll group persistence company boundaries", () => {
  it("scopes group operations and membership to their company and type", async () => {
    await withRolledBackPool(async (client) => {
      const tag = `PG-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
      async function one(sql: string, values: unknown[]) {
        const result = await client.query<{ id: number }>(sql, values);
        return result.rows[0].id;
      }
      const company = await one("INSERT INTO companies(code,name) VALUES($1,$2) RETURNING id", [
        tag + "-A",
        tag + "-A",
      ]);
      const other = await one("INSERT INTO companies(code,name) VALUES($1,$2) RETURNING id", [tag + "-B", tag + "-B"]);
      const group = await one(
        "INSERT INTO employee_groups(company_id,name,group_type) VALUES($1,'Payroll test','Worker') RETURNING id",
        [company]
      );
      const employee = await one(
        "INSERT INTO employees(company_id,code,first_name,last_name,join_date,employee_type) VALUES($1,$2,'Local','Worker','2026-01-01','Worker') RETURNING id",
        [company, tag + "-LOCAL"]
      );
      const foreign = await one(
        "INSERT INTO employees(company_id,code,first_name,last_name,join_date,employee_type) VALUES($1,$2,'Foreign','Worker','2026-01-01','Worker') RETURNING id",
        [other, tag + "-FOREIGN"]
      );
      const nonWorker = await one(
        "INSERT INTO employees(company_id,code,first_name,last_name,join_date,employee_type) VALUES($1,$2,'Local','Employee','2026-01-01','Employee') RETURNING id",
        [company, tag + "-NOT-WORKER"]
      );

      expect(await getEmployeeGroupById(group, other)).toBeUndefined();
      expect(await updateEmployeeGroup(group, other, { name: "Wrong tenant" })).toBeUndefined();
      expect(await deleteEmployeeGroup(group, other)).toBe(false);
      expect(await deleteEmployeeGroup(group, company, "Employee")).toBe(false);
      expect(await addEmployeeToGroup(group, foreign, company)).toBe("member-not-found");
      expect(await addEmployeeToGroup(group, nonWorker, company)).toBe("worker-required");
      expect(await updateEmployeeGroup(group, company, { name: "Edited" })).toMatchObject({
        companyId: company,
        name: "Edited",
      });

      expect(await addEmployeeToGroup(group, employee, company, "Worker")).toBe("ok");
      expect(await addEmployeeToGroup(group, employee, company, "Worker")).toBe("ok");
      expect(await getEmployeeGroupMembers(group, company, "Worker")).toHaveLength(1);
      expect(await getEmployeeGroupMembers(group, other)).toEqual([]);
      expect(await removeEmployeeFromGroup(group, employee, other)).toBe(false);

      // Legacy malformed memberships must not expose employee details.
      await client.query("INSERT INTO employee_group_members(employee_group_id, employee_id) VALUES($1, $2)", [
        group,
        foreign,
      ]);
      expect(await getEmployeeGroupMembers(group, company)).toEqual([
        expect.objectContaining({ employeeId: employee }),
      ]);
      expect(await removeEmployeeFromGroup(group, employee, company, "Worker")).toBe(true);
      expect(await getEmployeeGroupMembers(group, company)).toEqual([]);
      expect(await deleteEmployeeGroup(group, company, "Worker")).toBe(true);
      expect(
        (await client.query("SELECT 1 FROM employee_group_members WHERE employee_group_id=$1", [group])).rowCount
      ).toBe(0);
    });
  });
});
