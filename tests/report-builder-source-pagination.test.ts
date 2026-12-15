import { describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { DatabaseOrTransaction } from "../server/db";
import { reportSourceRequestSchema } from "../shared/reportBuilder/dataSources";
import { readRecordSource } from "../server/services/reportBuilder/source-engine/readRecordSource";
import { RECORD_SOURCE_BY_ID } from "../server/services/reportBuilder/source-engine/sourceCatalog";
import { defined } from "@shared/defined";

const source = defined(RECORD_SOURCE_BY_ID.get("erp-containers"), "source");
const request = reportSourceRequestSchema.parse({ source: "erp-containers", companyIds: [1] });
const row = (recordId: number, companyId = 1) => ({ companyId, recordId });
function fixture(pages: ReturnType<typeof row>[][]) {
  const execute = vi.fn();
  for (const rows of pages) execute.mockResolvedValueOnce({ rows });
  const executor: Pick<DatabaseOrTransaction, "execute"> = { execute };
  return { execute, executor };
}

describe("report source keyset pagination", () => {
  it("uses an ordered keyset and retains the lookahead row on the following page", async () => {
    const { execute, executor } = fixture([
      [row(1), row(4), row(8)],
      [row(8), row(11)],
    ]);
    const result = await readRecordSource(executor, source, request, 1, { remaining: 4, pageSize: 2 });
    expect(result.map((record) => record.recordId)).toEqual([1, 4, 8, 11]);
    const dialect = new PgDialect();
    const first = dialect.sqlToQuery(execute.mock.calls[0][0]);
    const next = dialect.sqlToQuery(execute.mock.calls[1][0]);
    expect(first.sql).toContain("ORDER BY t.id ASC LIMIT");
    expect(first.sql).toContain("t.company_id =");
    expect(first.params).toEqual([1, 0, 3]);
    expect(next.params).toEqual([1, 4, 3]);
  });

  it("rejects a duplicate identity at the page boundary", async () => {
    const { executor } = fixture([[row(1), row(2), row(2)]]);
    await expect(readRecordSource(executor, source, request, 1, { remaining: 10, pageSize: 2 })).rejects.toMatchObject({
      code: "SOURCE_CONTRACT",
    });
  });

  it("rejects wrong-company rows and non-advancing identities", async () => {
    const other = fixture([[row(1, 2)]]);
    await expect(
      readRecordSource(other.executor, source, request, 1, { remaining: 10, pageSize: 2 })
    ).rejects.toMatchObject({
      code: "SOURCE_CONTRACT",
    });
    const backward = fixture([[row(1), row(4), row(8)], [row(4)]]);
    await expect(
      readRecordSource(backward.executor, source, request, 1, { remaining: 10, pageSize: 2 })
    ).rejects.toMatchObject({
      code: "SOURCE_CONTRACT",
    });
  });

  it("blocks overflow instead of returning truncated data", async () => {
    const { executor } = fixture([
      [row(1), row(2), row(3)],
      [row(3), row(4)],
    ]);
    await expect(readRecordSource(executor, source, request, 1, { remaining: 3, pageSize: 2 })).rejects.toMatchObject({
      code: "SOURCE_LIMIT",
    });
    const zero = fixture([[row(1)]]);
    await expect(
      readRecordSource(zero.executor, source, request, 1, { remaining: 0, pageSize: 2 })
    ).rejects.toMatchObject({
      code: "SOURCE_LIMIT",
    });
  });

  it("rejects missing required records even if another record exists", async () => {
    const { executor } = fixture([[row(1)]]);
    await expect(
      readRecordSource(executor, source, { ...request, recordIds: [1, 2] }, 1, { remaining: 10 })
    ).rejects.toMatchObject({
      code: "MISSING_RECORD",
    });
  });

  it("enforces the remaining byte budget page by page", async () => {
    const { executor } = fixture([[row(1), row(2), row(3)], [row(3)]]);
    const bytes = Buffer.byteLength(JSON.stringify(row(1)), "utf8") * 2;
    await expect(
      readRecordSource(executor, source, request, 1, { remaining: 10, pageSize: 2, maxBytes: bytes })
    ).rejects.toMatchObject({ code: "SOURCE_LIMIT" });
  });

  it("checks cancellation before requesting another page", async () => {
    const { execute, executor } = fixture([[row(1), row(2), row(3)]]);
    let calls = 0;
    const checkpoint = () => {
      if (++calls === 3) throw new Error("cancelled");
    };
    await expect(
      readRecordSource(executor, source, request, 1, { remaining: 10, pageSize: 2, checkpoint })
    ).rejects.toThrow("cancelled");
    expect(execute).toHaveBeenCalledTimes(1);
  });
});
