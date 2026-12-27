/**
 * A company id the caller names in the path, query or body, held to the
 * request's own company.
 *
 * The company-scope boundary reads a caller-supplied companyId with Number(),
 * so "120e-1" passes it as company 12, while parseInt() reads the same text
 * as company 120. Routes that still take a company id from the request use
 * this instead of parsing it themselves: only the canonical form of the
 * session company (42 or "42") is accepted, so the id a handler acts on is
 * always the one the boundary authorized.
 */
import type { Request } from "express";

import { strictIds } from "../../services/helpers/companyOwnership";
import { resolveActiveCompanyId } from "./resolveActiveCompanyId";

/**
 * The request's own company when `requested` names it canonically, or when
 * `requested` is absent and `required` is false. Null otherwise: no session
 * company, a non-canonical id, or another company's id. Callers answer null
 * like a missing company (404), so the reply never reveals that it exists.
 */
export function requestedSessionCompanyId(
  req: Request,
  requested: unknown,
  { required = false }: { required?: boolean } = {}
): number | null {
  const active = resolveActiveCompanyId(req);
  if (!active) return null;
  const ids = strictIds([requested]);
  if (ids === null) return null;
  if (ids.length === 0) return required ? null : active;
  return ids[0] === active ? active : null;
}
