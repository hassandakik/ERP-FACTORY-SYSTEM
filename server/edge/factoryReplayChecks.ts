import type { Phase9FactoryRequestPayload, Phase9FactoryRowKey } from "./factoryRequestEnvelope.d.mts";
import { getReplayApp } from "../offline/factoryReplay/injectRequest";
import { matchFactoryOfflineRoute } from "../offline/factoryReplay/factoryOfflineRoutes";
import { localIdOf } from "../offline/factoryReplay/factoryRowCanonical";
import { Phase9ApplyRefusal, Phase9EventConflict } from "./cloudEventStore.mjs";
import {
  PHASE9_FACTORY_REPLAY_APP_MISSING,
  PHASE9_FACTORY_REVIEW_CONFLICT,
  PHASE9_FACTORY_ROW_CHANGED_CONFLICT,
} from "./factoryRequestEnvelope.mjs";
import { Phase9PcRecordNotYetSynced } from "./pcRecordMap.mjs";
import { type Phase9FactoryRequestEvent } from "./factoryRequestApplyHelpers";
import type { Context } from "./factoryRequestApply";

export function replyToReplay(
  firstCloudId: number | null,
  pathRef: number | undefined,
  event: Phase9FactoryRequestEvent,
  p: Phase9FactoryRequestPayload
) {
  return {
    outcome: "cloud-applied" as const,
    cloudRef: firstCloudId ?? pathRef ?? event.companyId,
    businessDate: p.businessDate,
  };
}

export function hasLocalKey(key: Phase9FactoryRowKey) {
  return Object.values(key).some((value) => localIdOf(value) !== null) ? null : key;
}

export function rejectConflicts(
  changed: { table: string; key: Record<string, unknown> }[],
  context: Context,
  review: boolean
) {
  if (review && !context.overrideConflicts.includes(PHASE9_FACTORY_REVIEW_CONFLICT)) {
    throw new Phase9EventConflict(PHASE9_FACTORY_REVIEW_CONFLICT, {
      changedInCloud: changed.length,
      rows: changed.slice(0, 20),
    });
  }
  if (!review && changed.length && !context.overrideConflicts.includes(PHASE9_FACTORY_ROW_CHANGED_CONFLICT)) {
    throw new Phase9EventConflict(PHASE9_FACTORY_ROW_CHANGED_CONFLICT, { rows: changed.slice(0, 20) });
  }

  // 4. Replay through the live route on this transaction.
  const app = getReplayApp();
  if (!app) throw new Error(PHASE9_FACTORY_REPLAY_APP_MISSING);
  return app;
}

export function requireDependencies(missing: number[]) {
  if (missing.length) throw new Phase9PcRecordNotYetSynced(missing.map((id) => `row:${id}`));

  // 3. Rows the PC changed must be unchanged in the cloud.
  const changed: Array<{ table: string; key: Record<string, unknown> }> = [];
  return changed;
}

export function resolveSite(context: Context, p: Phase9FactoryRequestPayload) {
  const site = context.pcRecordSite ?? context.siteId;
  if (!site) throw new Phase9ApplyRefusal("PHASE9_PC_RECORD_SITE_MISSING");
  const match = matchFactoryOfflineRoute(p.method, p.path);
  if (!match || match.route.path !== p.route) {
    throw new Phase9EventConflict("PHASE9_FACTORY_ROUTE_NOT_OFFLINE", { method: p.method, route: p.route });
  }
  return { site, match };
}
