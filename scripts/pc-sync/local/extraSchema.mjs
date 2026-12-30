// Parts of the pc_local schema (the PC's own database only) kept out of localStore.mjs.
import { BALE_NUMBERS_SQL } from "./baleNumbers.mjs";

const PEOPLE_SESSIONS_SQL = String.raw`
-- Office main PC: the cloud session of each person who signed in here (server/offline/pcLocal/peopleSessions.mjs).
CREATE TABLE IF NOT EXISTS pc_local.cloud_sessions (
  user_id text PRIMARY KEY,
  sealed_cookie text NOT NULL,
  -- The cloud no longer accepts it: the person signs in here again.
  expired boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- The bytes of a recorded request's body (a file upload), until it is delivered.
CREATE TABLE IF NOT EXISTS pc_local.request_files (
  operation_id uuid PRIMARY KEY REFERENCES pc_local.outbox (operation_id) ON DELETE CASCADE,
  content bytea NOT NULL
);
`;

/** @param {{ query: Function }} client the PC's own database */
export async function prepareExtraSchema(client) {
  await client.query(PEOPLE_SESSIONS_SQL);
  await client.query(BALE_NUMBERS_SQL);
}
