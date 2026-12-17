import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { pool } from "../server/db";

// Exercise the migration's evidence predicate in PostgreSQL using only values.
// This does not exercise the deferred trigger or post a transaction.
it("permits only freight-only evidence after the Lubumbashi cutoff", async () => {
  const migration = readFileSync("migrations/0085_lubumbashi_locked_freight.sql", "utf8");
  const predicate = migration.match(/AND (r\.kind='line_edit'[\s\S]*?)\s+AND CASE WHEN TG_WHEN=/)?.[1];
  if (!predicate || predicate.includes(";")) throw new Error("Missing freight evidence predicate");
  const query = `
    SELECT scenario, coalesce((r.kind='line_edit' AND r.posting_date>cutoff
        AND r.evidence->>'historicalAdjustment'='true'
        AND NOT (r.evidence ? 'articleCorrections')
        AND r.evidence#>>'{costAdjustment,version}' IN ('2','3')
        AND (r.evidence#>>'{costAdjustment,goodsDelta}')::numeric=0
        AND (r.evidence#>>'{costAdjustment,before,freight}')::numeric=OLD.freight
        AND (r.evidence#>>'{costAdjustment,after,freight}')::numeric=NEW.freight
        AND (r.evidence#>'{costAdjustment,before}')-'freight' =
            (r.evidence#>'{costAdjustment,after}')-'freight'
        AND r.amount_after-r.amount_before=NEW.freight-OLD.freight),false) AS allowed
    FROM (VALUES (100::numeric,500::numeric)) old(freight,confirmed_landed_cost)
    CROSS JOIN (VALUES ('up'),('down'),('backdated'),('goods'),('other_charge'),
        ('wrong_amount'),('article'),('wrong_freight'),('no_evidence')) cases(scenario)
    CROSS JOIN LATERAL (
      SELECT old.freight+CASE WHEN scenario='down' THEN -1 ELSE 1 END freight,
             DATE '2026-12-08' cutoff
    ) new
    CROSS JOIN LATERAL (
      SELECT 'line_edit' kind, CASE WHEN scenario='backdated' THEN cutoff ELSE cutoff+1 END posting_date,
        old.confirmed_landed_cost amount_before,
        old.confirmed_landed_cost+new.freight-old.freight+CASE WHEN scenario='wrong_amount' THEN 1 ELSE 0 END amount_after,
        jsonb_build_object('historicalAdjustment',scenario<>'no_evidence','costAdjustment',
          jsonb_build_object('version',2,'goodsDelta',CASE WHEN scenario='goods' THEN 1 ELSE 0 END,
            'before',jsonb_build_object('freight',old.freight,'discount',0),
            'after',jsonb_build_object('freight',new.freight+CASE WHEN scenario='wrong_freight' THEN 1 ELSE 0 END,
              'discount',CASE WHEN scenario='other_charge' THEN 1 ELSE 0 END)))
        || CASE WHEN scenario='article' THEN '{"articleCorrections":[]}'::jsonb ELSE '{}'::jsonb END evidence
    ) r ORDER BY scenario
  `;
  expect(query).toContain(`coalesce((${predicate}),false)`);
  const { rows } = await pool.query(query);
  expect(rows).toHaveLength(9);
  expect(rows.filter((row) => row.allowed).map((row) => row.scenario)).toEqual(["down", "up"]);
});
