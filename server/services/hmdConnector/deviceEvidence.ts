import type { PhysicalEvidence } from "./modulePhysical";

// The host provisions the table separately. No registration or insert capability
// is available to the connector. Keep consumed rows to reject device retries.
const fresh = `consumed_at is null and received_at<=clock_timestamp()
 and received_at>clock_timestamp()-interval '5 minutes'
 and (data->>'expiresAt')::bigint>extract(epoch from clock_timestamp())*1000`;
export const deviceEvidence: PhysicalEvidence = {
  async lock(client, id) {
    const result = await client.query<{ data: Awaited<ReturnType<PhysicalEvidence["lock"]>> }>(
      `select data from hmd_physical_evidence where id=$1 and ${fresh} for update`,
      [id]
    );
    return result.rows[0]?.data ?? null;
  },
  async consume(client, id) {
    return (
      (
        await client.query(`update hmd_physical_evidence set consumed_at=clock_timestamp() where id=$1 and ${fresh}`, [
          id,
        ])
      ).rowCount === 1
    );
  },
};
