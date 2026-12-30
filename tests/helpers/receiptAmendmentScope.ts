import type { PoolClient } from "pg";
import { expect } from "vitest";

/** The one container migration 0131 lets a historical receipt amendment restate. */
const APPROVED_CONTAINER = "c.company_id=13 AND c.container_number='INV-012014'";

/**
 * Points the live database rule at the fixture's own container, for this
 * transaction only: the caller must run inside `withRolledBackPool`. Every
 * other condition of the installed rule stays exactly as the migrations left it.
 */
export async function approveAmendmentOfContainer(client: PoolClient, tradeId: number) {
  const { rows: rules } = await client.query<{ definition: string }>(
    "SELECT pg_get_functiondef('public.ic_receipt_amendment_transition_allowed(text,jsonb,jsonb)'::regprocedure) AS definition"
  );
  const { rows: containers } = await client.query<{ scope: string }>(
    `SELECT format('c.company_id=%s AND c.container_number=%L', c.company_id, c.container_number) AS scope
       FROM intercompany_trades t JOIN containers c ON c.id=t.physical_container_id WHERE t.id=$1`,
    [tradeId]
  );
  const parts = rules[0].definition.split(APPROVED_CONTAINER);
  expect(parts, "the rule names exactly one approved container").toHaveLength(2);
  await client.query(parts.join(containers[0].scope));
}
