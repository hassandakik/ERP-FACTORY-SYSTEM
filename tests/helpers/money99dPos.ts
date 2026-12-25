/** Cashiers for the point-of-sale rule tests, each signed in at one location (or at none). */
import type { FactoryWorld } from "./rolledBackFactoryApp";

let cashiers = 0;

/** A signed-in cashier whose company role is bound to `locationId`. */
export async function cashierAt(w: FactoryWorld, locationId: number | null) {
  const agent = await w.agentFor("POS");
  const [user] = await w.q<{ id: string }>(
    `SELECT u.id FROM users u JOIN user_company_roles r ON r.user_id = u.id
      WHERE r.company_id = $1 AND r.role = 'POS' ORDER BY u.username DESC LIMIT 1`,
    [w.companyId]
  );
  cashiers += 1;
  await w.q(
    "UPDATE user_company_roles SET assigned_location_id = $1, pos_station = $4 WHERE user_id = $2 AND company_id = $3",
    [locationId, user.id, w.companyId, (cashiers % 9) + 1]
  );
  const set = await agent.post("/api/auth/set-company").send({ companyId: w.companyId });
  if (set.status !== 200) throw new Error(`set-company failed: ${set.status} ${set.text}`);
  return { agent, userId: user.id };
}
