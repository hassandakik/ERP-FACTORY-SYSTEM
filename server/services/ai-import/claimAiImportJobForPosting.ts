import { db } from "../../db";
import { postRows } from "../../routes/ai-import/_helpers";
import { aiImportRows } from "@shared/schema";
import { eq } from "drizzle-orm";

interface ClaimAiImportJobForPostingInput {
  companyId: number;
  userId: string;
  username: string;
  job: { importType: string };
  rowsToPost: { id: number; mappedData: unknown }[];
}

export function claimAiImportJobForPosting({
  companyId,
  userId,
  username,
  job,
  rowsToPost,
}: ClaimAiImportJobForPostingInput) {
  return db.transaction(async (tx) => {
    const results = await postRows(companyId, userId, username, job.importType, rowsToPost, tx);

    // Update each row with the created record info
    for (const r of results) {
      await tx
        .update(aiImportRows)
        .set({
          status: "posted",
          createdRecordType: r.recordType,
          createdRecordId: r.recordId,
        })
        .where(eq(aiImportRows.id, r.rowId));
    }

    return results;
  });
}
