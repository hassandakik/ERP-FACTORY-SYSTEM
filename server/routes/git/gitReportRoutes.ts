/**
 * GIT routes - Read-only GIT reports: agent/duty balances, container lists, summaries, at-port and truck location.
 *
 * Registered by ./index.ts in the same order as the original single file;
 * Express resolves first-match, so that order is behaviour.
 */
import { applyLoadedColumnHeaders, loadedColumnFacet, searchLoadedColumnFacet } from "@shared/loadedColumnHeaders";
import { trackingColumnContract, trackingColumnKinds, trackingColumnValues } from "@shared/trackingColumnHeaders";
import type { Express, Request, Response } from "express";
import { logger } from "../../lib/logger";
import { requireAuth, requireRole } from "../../auth";
import { ContinuousCursorError, continuousCursorScope } from "../../lib/continuousCursor";
import {
  resolveGitCompanyScope,
  fetchActiveContainers,
  loadCompanyNames,
  enrichContainers,
} from "../../lib/gitHelpers";
import type { EnrichedContainer } from "../../lib/gitHelpers";
import { withGitContainerReadScope } from "../../lib/gitHelpersHelpers";
import {
  applyGitTableFilters,
  buildGitFacets,
  buildGitTableSummary,
  parseGitPagination,
  sortGitRows,
  toGitCompactRow,
  type GitListingQuery,
} from "./gitListingProfiles";
import {
  createGitContinuousSnapshot,
  GitContinuousSnapshotError,
  readGitContinuousSnapshot,
} from "./gitContinuousSnapshots";
import { registerGitAgentDutySummaryRoutes } from "./registerGitAgentDutySummaryRoutes";
import { registerGitContainerRoutes } from "./registerGitContainerRoutes";
import { registerGitSummaryRoutes } from "./registerGitSummaryRoutes";
import { knownError, knownErrorReply } from "../../lib/knownErrorReply";
import { sendHttpError, UNEXPECTED_FAILURE } from "../../lib/httpHandlers";

const replyToKnownError = knownErrorReply([
  knownError(GitContinuousSnapshotError),
  knownError(ContinuousCursorError, { status: 400 }),
]);

function continuousChunkSize(req: Request): number {
  const parsed = Number.parseInt(String(req.query.limit ?? req.query.pageSize ?? "50"), 10);
  return Math.min(100, Number.isFinite(parsed) && parsed > 0 ? parsed : 50);
}

function continuousQueryIdentity(req: Request): Array<[string, string | string[]]> {
  const ignored = new Set(["continuous", "cursor", "page", "offset"]);
  return Object.entries(req.query)
    .filter(([key, value]) => !ignored.has(key) && value !== undefined)
    .map(([key, value]) => {
      const normalized = Array.isArray(value)
        ? value.map(String).sort((left, right) => left.localeCompare(right))
        : String(value);
      return [key, normalized] as [string, string | string[]];
    })
    .sort(([left], [right]) => left.localeCompare(right));
}

/** A linked container keeps its source company's id while it shows in the destination scope, so both names are resolved. */
async function loadContainersWithOwners(
  scope: Parameters<typeof withGitContainerReadScope>[0],
  companyIds: number[],
  includeOffloaded: boolean
) {
  const [raw, scopeNameMap] = await withGitContainerReadScope(scope, () =>
    Promise.all([fetchActiveContainers(companyIds, { includeOffloaded }), loadCompanyNames(companyIds)])
  );
  const ownerIds = [...new Set(raw.map((row) => row.companyId))].filter(
    (id) => Number.isInteger(id) && !(id in scopeNameMap)
  );
  const ownerNameMap =
    ownerIds.length > 0 ? await withGitContainerReadScope(scope, () => loadCompanyNames(ownerIds)) : {};
  const nameMap = { ...scopeNameMap, ...ownerNameMap };
  return { raw, nameMap };
}

export function registerGitReportRoutes(app: Express) {
  registerGitAgentDutySummaryRoutes(app);

  // ─── Shared inner helper ────────────────────────────────────────────────────
  // Resolves scope, fetches+enriches active containers, applies query filters,
  // then calls the route-specific shaper function. Read-only: zero mutations.

  async function handleGitListing(
    req: Request,
    res: Response,
    preFilter?: (rows: EnrichedContainer[]) => EnrichedContainer[]
  ): Promise<void> {
    try {
      const userId: string = (req.user as { id: string }).id;
      const role = userRole(req);
      const sessionCompanyId: number | undefined = req.session?.currentCompanyId;

      const scope = await resolveGitCompanyScope(
        userId,
        role,
        req.query as Record<string, string | undefined>,
        sessionCompanyId
      );
      if ("error" in scope) {
        res.status(scope.status).json({ message: scope.error, code: scope.code });
        return;
      }

      const companyIds = scope.mode === "all" ? scope.companyIds : [scope.companyId];
      const listingQuery = req.query as GitListingQuery;
      const headers = trackingColumnContract.parse(req.query.headerFilters);
      if (!headers) {
        res.status(400).json({ message: "Invalid Tracking column filters" });
        return;
      }
      const { headerField, headerSearch = "", headerOffset = "0" } = req.query;
      if (trackingHeader(headerField, headerSearch, headerOffset, req)) {
        res.status(400).json({ message: "Invalid Tracking column value request" });
        return;
      }
      const continuous = continuousMode(req);
      const chunkSize = continuousChunkSize(req);
      const continuousScope = continuousCursorScope("git-containers", {
        userId,
        path: req.path,
        companyIds: [...companyIds].sort((left, right) => left - right),
        query: continuousQueryIdentity(req),
      });

      const applyContinuousOptions = async () => {
        if (continuous && typeof req.query.cursor === "string" && req.query.cursor.trim()) {
          const chunk = await readGitContinuousSnapshot<
            ReturnType<typeof toGitCompactRow> | EnrichedContainer,
            unknown,
            unknown
          >({
            scope: continuousScope,
            cursor: req.query.cursor.trim(),
            limit: chunkSize,
          });
          res.setHeader("Cache-Control", "private, no-store");
          if (scope.mode === "all") {
            res.json({ mode: "all", limit: chunkSize, ...chunk });
          } else {
            res.json({ mode: "single", companyId: scope.companyId, limit: chunkSize, ...chunk });
          }
          return { value: undefined };
        }
        return null;
      };
      const applyContinuousOptionsResult = await applyContinuousOptions();
      if (applyContinuousOptionsResult) return applyContinuousOptionsResult.value;

      const includeOffloaded = req.query.includeOffloaded === "true";

      const { raw, nameMap } = await loadContainersWithOwners(scope, companyIds, includeOffloaded);

      let enriched = enrichContainers(raw, nameMap);

      // Route-level pre-filter (e.g. at-port, truck-location)
      if (preFilter) enriched = preFilter(enriched);

      const facets = buildGitFacets(enriched);
      const existingMatches = sortGitRows(applyGitTableFilters(enriched, listingQuery), listingQuery.sort);
      if (trackingColumnContract.isField(headerField)) {
        const values = loadedColumnFacet(
          existingMatches,
          headers,
          trackingColumnValues,
          headerField,
          trackingColumnKinds
        );
        res.setHeader("Cache-Control", "private, no-store");
        res.json(searchLoadedColumnFacet(values, String(headerSearch), Number(headerOffset)));
        return;
      }
      const filtered =
        req.query.headerFilters === undefined
          ? existingMatches
          : applyLoadedColumnHeaders(existingMatches, headers, trackingColumnValues, trackingColumnKinds);
      const summary = buildGitTableSummary(filtered);
      const asOf = new Date().toISOString();

      if (continuous) {
        const buildContinuousRows = async () => {
          const continuousRows = listingQuery.profile === "full" ? filtered : filtered.map(toGitCompactRow);
          const chunk = await createGitContinuousSnapshot({
            scope: continuousScope,
            rows: continuousRows,
            facets,
            summary,
            asOf,
            limit: chunkSize,
          });
          res.setHeader("Cache-Control", "private, no-store");
          if (scope.mode === "all") {
            res.json({ mode: "all", limit: chunkSize, ...chunk });
          } else {
            const companyName = nameMap[scope.companyId] ?? `Company ${scope.companyId}`;
            res.json({ mode: "single", companyId: scope.companyId, companyName, limit: chunkSize, ...chunk });
          }
          return;
        };
        return await buildContinuousRows();
      }

      const applyListingOptions = () => {
        const explicitFull = listingQuery.all === "true" || listingQuery.profile === "full";
        const { page, pageSize } = parseGitPagination(listingQuery);
        const totalPages = filtered.length === 0 ? 0 : Math.ceil(filtered.length / pageSize);
        const safePage = totalPages === 0 ? 1 : Math.min(page, totalPages);
        const safeOffset = (safePage - 1) * pageSize;
        const selectedRows = explicitFull ? filtered : filtered.slice(safeOffset, safeOffset + pageSize);
        const containers = explicitFull ? selectedRows : selectedRows.map(toGitCompactRow);
        const pageMeta = explicitFull
          ? { page: 1, pageSize: filtered.length, totalPages: filtered.length > 0 ? 1 : 0, hasMore: false }
          : { page: safePage, pageSize, totalPages, hasMore: safePage < totalPages };

        res.setHeader("Cache-Control", "private, max-age=30, stale-while-revalidate=30");
        if (scope.mode === "all") {
          res.json({
            asOf,
            mode: "all",
            total: filtered.length,
            containers,
            facets,
            summary,
            ...pageMeta,
          });
        } else {
          const companyName = nameMap[scope.companyId] ?? `Company ${scope.companyId}`;
          res.json({
            asOf,
            mode: "single",
            companyId: scope.companyId,
            companyName,
            total: filtered.length,
            containers,
            facets,
            summary,
            ...pageMeta,
          });
        }
      };
      applyListingOptions();
    } catch (err) {
      if (replyToKnownError(res, err)) return;
      logger.error("[gitRoutes] listing error:", { error: err });
      sendHttpError(res, err, UNEXPECTED_FAILURE);
    }
  }

  registerGitContainerRoutes(app, handleGitListing);

  registerGitSummaryRoutes(app, handleGitListing);

  /**
   * GET /api/git/truck-location
   *
   * Active containers that have a truck assigned (numberPlate is set).
   * Useful for real-time fleet positioning view.
   * All query params from /api/git/containers are supported on top.
   *
   * Read-only. No mutations.
   */
  app.get(
    "/api/git/truck-location",
    requireAuth,
    requireRole("Admin", "Owner", "ERP Tester", "View Only", "Create Only"),
    (req, res) => handleGitListing(req, res, (rows) => rows.filter((r) => !!(r.numberPlate ?? "").trim()))
  );
}

function trackingHeader(
  headerField: string | import("qs").ParsedQs | (string | import("qs").ParsedQs)[] | undefined,
  headerSearch: string | import("qs").ParsedQs | (string | import("qs").ParsedQs)[],
  headerOffset: string | import("qs").ParsedQs | (string | import("qs").ParsedQs)[],
  req: Request
) {
  return (
    headerField !== undefined &&
    (!trackingColumnContract.isField(headerField) ||
      typeof headerSearch !== "string" ||
      headerSearch.length > 500 ||
      headerSearch.includes("\u0000") ||
      typeof headerOffset !== "string" ||
      !/^\d{1,7}$/.test(headerOffset) ||
      req.query.cursor !== undefined)
  );
}

function userRole(req: Request) {
  return String(req.session?.currentRole ?? (req.user as { role: unknown }).role ?? "");
}

function continuousMode(req: Request) {
  return req.query.continuous === "1" || typeof req.query.cursor === "string";
}
