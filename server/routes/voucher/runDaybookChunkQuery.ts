// Extracted from ./daybookPaginationQueries.ts
import type { Request, Response } from "express";
import { pool } from "../../db";
import { parsePositiveInt } from "../../lib/listPagination";
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from "./daybookPaginationRoutesHelpers";
import { daybookChunkScope, decodeDaybookCursor, sendDaybookChunk } from "./daybookPaginationRoutesRequest";

/**
 * The `$n` placeholder for a parameter position (values.push(...) returns the
 * new length). Kept in this file so the raw-SQL scanner proves every
 * placeholder below is numeric-only text.
 */
export function placeholder(position: number): string {
  return `$${Math.trunc(position)}`;
}

type DaybookCursor = NonNullable<ReturnType<typeof decodeDaybookCursor>>;

function daybookCursorCondition(cursor: DaybookCursor | null, direction: "ASC" | "DESC", values: unknown[]): string {
  if (!cursor) return "TRUE";
  const dateParam = placeholder(values.push(cursor.sortDate));
  const rankParam = placeholder(values.push(cursor.typeRank));
  const idParam = placeholder(values.push(cursor.sortId));
  return direction === "ASC"
    ? `(sort_date > ${dateParam}::date OR (sort_date = ${dateParam}::date AND (type_rank > ${rankParam} OR (type_rank = ${rankParam} AND sort_id > ${idParam}))))`
    : `(sort_date < ${dateParam}::date OR (sort_date = ${dateParam}::date AND (type_rank > ${rankParam} OR (type_rank = ${rankParam} AND sort_id < ${idParam}))))`;
}

export interface DaybookQueryInput {
  req: Request;
  res: Response;
  companyId: number;
  values: unknown[];
  baseCtes: string;
  direction: "ASC" | "DESC";
  headerOrder?: { expression: string; direction: "ASC" | "DESC" } | null;
}

/** One keyset-paged chunk of the combined daybook (the continuous list). */
export async function runDaybookChunkQuery(
  input: DaybookQueryInput,
  scopeInput: Omit<Parameters<typeof daybookChunkScope>[0], "companyId" | "direction">
) {
  const { req, res, companyId, values, baseCtes } = input;
  const order = input.direction === "ASC" ? "ASC" : "DESC";
  const limit = Math.min(MAX_PAGE_SIZE, parsePositiveInt(req.query.limit ?? req.query.pageSize, DEFAULT_PAGE_SIZE));
  const scope = daybookChunkScope({ ...scopeInput, companyId, direction: order });
  const cursor = decodeDaybookCursor(scope, req);
  const cursorCondition = daybookCursorCondition(cursor, order, values);
  const totalExpression = cursor
    ? `${placeholder(values.push(cursor.total))}::int`
    : `(SELECT COUNT(*)::int FROM filtered)`;
  const chunkLimitParam = placeholder(values.push(limit + 1));
  const reverseDirection = order === "ASC" ? "DESC" : "ASC";
  const query = `
          WITH ${baseCtes},
          chunk_rows AS (
            SELECT *
            FROM filtered
            WHERE ${cursorCondition}
            ORDER BY sort_date ${order}, type_rank ASC, sort_id ${order}
            LIMIT ${chunkLimitParam}
          ),
          visible_rows AS (
            SELECT *
            FROM chunk_rows
            ORDER BY sort_date ${order}, type_rank ASC, sort_id ${order}
            LIMIT ${limit}
          )
          SELECT
            ${totalExpression} AS total,
            COALESCE(
              (
                SELECT jsonb_agg(
                  jsonb_build_object('_type', row_type, 'data', payload)
                  ORDER BY sort_date ${order}, type_rank ASC, sort_id ${order}
                )
                FROM visible_rows
              ),
              '[]'::jsonb
            ) AS items,
            EXISTS(SELECT 1 FROM chunk_rows OFFSET ${limit}) AS has_more,
            (
              SELECT jsonb_build_object(
                'sortDate', sort_date::text,
                'typeRank', type_rank,
                'sortId', sort_id
              )
              FROM visible_rows
              ORDER BY sort_date ${reverseDirection}, type_rank DESC, sort_id ${reverseDirection}
              LIMIT 1
            ) AS last_cursor
        `;
  const result = await pool.query(query, values);
  return sendDaybookChunk(req, res, { companyId, scope, cursor, limit, row: result.rows[0] ?? {} });
}
