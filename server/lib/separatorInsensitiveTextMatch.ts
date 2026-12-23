import { sql, type SQL, type SQLWrapper } from "drizzle-orm";
import { normalizeSearchText } from "@shared/searchNormalization";

const PLAIN_SEARCH = /^[ -~]*$/;
const LIKE_SYNTAX = /[%_\\]/;

/**
 * True when a text column contains the search as typed, or contains it once
 * separators and punctuation are ignored on both sides ("AB-12" finds "ab 12").
 *
 * Both tests imply that the search's letters and digits occur in the column in
 * order, with anything between them. For a plain search (ASCII, no LIKE
 * syntax, at least one letter or digit) that cheap condition runs first, so
 * the per-row regular expression only runs on the few rows that can match.
 */
export function separatorInsensitiveTextMatch(search: string): (column: SQLWrapper) => SQL {
  const typed = `%${search}%`;
  const letters = normalizeSearchText(search);
  const compact = `%${letters}%`;
  const matches = (column: SQLWrapper) => sql`(${column} ILIKE ${typed}
    OR regexp_replace(lower(coalesce(${column}::text, '')), '[^[:alnum:]]+', '', 'g') LIKE ${compact})`;
  if (!letters || !PLAIN_SEARCH.test(search) || LIKE_SYNTAX.test(search)) return matches;
  const inOrder = `%${[...letters].join("%")}%`;
  return (column) => sql`(lower(${column}) LIKE ${inOrder} AND ${matches(column)})`;
}
