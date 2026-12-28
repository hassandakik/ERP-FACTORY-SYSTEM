import { expect } from "vitest";

import type { FactoryWorld } from "./rolledBackFactoryApp";

/**
 * Give the login a second, ERP company and open it, as another browser tab would, then
 * read a Factory page so the session also remembers the Factory company. ERP addresses
 * must now use the ERP company and Factory addresses the Factory company.
 */
export async function openErpCompany(w: FactoryWorld): Promise<number> {
  const erpId = await w.one(
    `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1::varchar, $1::text, 'erp', 'USD') RETURNING id`,
    [`${w.tag}E`]
  );
  await w.q(`INSERT INTO user_company_roles (user_id, company_id, role) VALUES ($1, $2, 'Admin')`, [w.userId, erpId]);
  await openCompany(w, erpId);
  const factoryPage = await w.agent.get("/api/factory/worker-categories");
  expect(factoryPage.status, factoryPage.text).toBe(200);
  return erpId;
}

/** Switch the login to one of its companies. */
export async function openCompany(w: FactoryWorld, companyId: number): Promise<void> {
  const set = await w.agent.post("/api/auth/set-company").send({ companyId });
  expect(set.status, set.text).toBe(200);
}
