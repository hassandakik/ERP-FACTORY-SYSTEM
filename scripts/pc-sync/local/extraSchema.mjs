// Parts of the pc_local schema kept next to the code that uses them.
import { PEOPLE_SESSIONS_SQL } from "../../../server/offline/pcLocal/peopleSessions.mjs";
import { BALE_NUMBERS_SQL } from "./baleNumbers.mjs";

/** @param {{ query: Function }} client the PC's own database */
export async function prepareExtraSchema(client) {
  await client.query(PEOPLE_SESSIONS_SQL);
  await client.query(BALE_NUMBERS_SQL);
}
