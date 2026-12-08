import { describe, expect, it } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { containerDetailVisibilityCondition,isLinkedContainerDetailRead } from "../server/lib/containerDetailVisibilityCondition";

const dialect = new PgDialect();

describe("ERP container detail visibility without optional intercompany schema", () => {
  it("queries an owned container without mentioning a missing intercompany relation", () => {
    const query = dialect.sqlToQuery(containerDetailVisibilityCondition(671, 1, false));
    expect(query.sql).toContain('"containers"."id"');
    expect(query.sql).toContain('"containers"."company_id"');
    expect(query.sql).not.toContain("intercompany_trades");
    expect(query.params).toEqual([671, 1]);
  });

  it("includes only explicit active source-to-destination links when the table exists", () => {
    const query = dialect.sqlToQuery(containerDetailVisibilityCondition(671, 2, true));
    expect(query.sql).toContain("intercompany_trades trade");
    expect(query.sql).toContain("trade.physical_container_id");
    expect(query.sql).toContain("trade.destination_company_id");
    expect(query.sql).toContain("trade.source_company_id");
    expect(query.sql).toContain("trade.state = 'active'");
    expect(query.params).toEqual([671, 2, 2]);
  });

  it("does not include linked-company access in owner-only mode", () => {
    const query = dialect.sqlToQuery(containerDetailVisibilityCondition(671, 2, false));
    expect(query.params).toEqual([671, 2]);
    expect(query.sql).not.toContain("EXISTS");
  });
});

it("limits the linked destination resource exception to the exact container GET",()=>{
  expect(isLinkedContainerDetailRead("GET","/api/containers/687","container")).toBe(true);
  for(const method of ["POST","PUT","PATCH","DELETE"])expect(isLinkedContainerDetailRead(method,"/api/containers/687","container")).toBe(false);
  for(const path of ["/api/containers/687/offload","/api/factory/containers/687","/api/ledger-accounts/687","/api/containers/0"])expect(isLinkedContainerDetailRead("GET",path,"container")).toBe(false);
  expect(isLinkedContainerDetailRead("GET","/api/containers/687","ledger-account")).toBe(false);
});
