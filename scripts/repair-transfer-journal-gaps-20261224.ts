/**
 * One-time repair of nine stock transfers whose journal lost a movement
 * (see server/services/inventory/transfer-journal-repair).
 *
 * Preview, which rolls everything back:
 *   npx tsx scripts/repair-transfer-journal-gaps-20261224.ts
 * Apply, after reviewing the preview:
 *   npx tsx scripts/repair-transfer-journal-gaps-20261224.ts --apply --confirm=TRANSFER_JOURNAL_14
 */
import { db, pool } from "../server/db";
import { repairTransferJournalGapsTx } from "../server/services/inventory/transfer-journal-repair/repairTransferJournalGaps";
import {
  TRANSFER_JOURNAL_GAP_COMPANY_ID,
  TRANSFER_JOURNAL_GAPS,
} from "../server/services/inventory/transfer-journal-repair/transferJournalGaps";

const apply = process.argv.includes("--apply");
if (apply && !process.argv.includes("--confirm=TRANSFER_JOURNAL_14")) throw new Error("Explicit confirmation required");

type Report = Awaited<ReturnType<typeof repairTransferJournalGapsTx>>;
class PreviewRollback extends Error {
  constructor(readonly report: Report) {
    super("Preview rolled back");
  }
}

function print(mode: string, report: Report) {
  console.log(`${mode}: ${report.status}, ${report.added.length} movements`);
  console.table(report.added);
  console.table(report.stock);
}

async function main() {
  try {
    const report = await db.transaction(async (tx) => {
      const result = await repairTransferJournalGapsTx(tx, {
        companyId: TRANSFER_JOURNAL_GAP_COMPANY_ID,
        gaps: TRANSFER_JOURNAL_GAPS,
      });
      if (!apply) throw new PreviewRollback(result);
      return result;
    });
    print("APPLIED", report);
  } catch (error) {
    if (!(error instanceof PreviewRollback)) throw error;
    print("PREVIEW, nothing was saved", error.report);
  }
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
