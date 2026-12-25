/** An employee document keeps its own name on download, also when the name is Arabic. */
import { expect, it } from "vitest";

import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

it.each([
  ["عقد العمل.pdf", "%D8%B9%D9%82%D8%AF%20%D8%A7%D9%84%D8%B9%D9%85%D9%84.pdf"],
  ["contract.pdf", "contract.pdf"],
])("downloads %s", async (fileName, encoded) => {
  await withFactoryWorld(async (w) => {
    const employeeId = await w.one(
      `INSERT INTO employees (company_id, code, first_name, last_name, join_date)
       VALUES ($1, $2, 'Named', 'Worker', '2026-01-01') RETURNING id`,
      [w.companyId, w.tag]
    );
    const docId = await w.one(
      `INSERT INTO erp_worker_docs (company_id, employee_id, file_name, file_type, file_size, file_data)
       VALUES ($1, $2, $3, 'application/pdf', 4, $4) RETURNING id`,
      [w.companyId, employeeId, fileName, Buffer.from("%PDF").toString("base64")]
    );

    const res = await w.agent.get(`/api/erp-worker-docs/${docId}/download`);

    expect(res.status, res.text).toBe(200);
    expect(res.headers["content-disposition"]).toContain(`filename*=UTF-8''${encoded}`);
    expect(res.body.toString()).toBe("%PDF");
  });
});
