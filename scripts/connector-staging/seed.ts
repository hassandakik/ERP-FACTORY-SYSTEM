import { pool } from "../../server/db";
import { addSampleCompany } from "./sampleRecords";

try {
  console.log(`Sample company ${await addSampleCompany()} created.`);
} finally {
  await pool.end();
}
