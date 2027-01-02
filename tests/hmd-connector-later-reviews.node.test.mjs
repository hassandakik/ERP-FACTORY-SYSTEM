import assert from "node:assert/strict";
import test from "node:test";
import { verifyAiAssistantDates } from "../scripts/lib/hmd-connector-ai-dates.mjs";
import { verifyConnectorAdministrationDelta, verifySplitVoucherDelta } from "../scripts/lib/hmd-connector-contract.mjs";
import { verifyStockSummaryDelta } from "../scripts/lib/hmd-connector-stock-summary.mjs";
import { administrationReview } from "./helpers/hmdConnectorAdministrationReview.mjs";
import { administrationDelta, readBeforeStockSummary } from "./helpers/hmdConnectorLaterReviews.mjs";
import { readErp, stockSummaryDelta, stockSummaryReview } from "./helpers/hmdConnectorStockSummaryReview.mjs";
import {
  pendingBalesDelta,
  pendingBalesReview,
  readErp as readNow,
  verifyPendingBales,
} from "./helpers/hmdConnectorPendingBalesReview.mjs";
import { splitVouchers, transferConfirmation } from "./helpers/hmdConnectorReviews.mjs";

test("split voucher plans and the connector's own switch stay outside the connector", () => {
  const lock = { sources: structuredClone(transferConfirmation.sources) };
  const counts = { baselineRegistrations: 2660, accessRegistrations: 2697, reviewedAdditions: 37 };
  const reconciliation = { ...structuredClone(lock), ...counts };
  verifySplitVoucherDelta(splitVouchers, [transferConfirmation], administrationDelta.read).apply(lock, reconciliation);
  assert.deepEqual(lock.sources, splitVouchers.sources);
  administrationDelta.apply(lock, reconciliation);
  assert.deepEqual(lock.sources, [splitVouchers.sources[0], administrationReview.sources[0]]);
  const { sources, ...after } = reconciliation;
  assert.deepEqual(sources, lock.sources);
  assert.deepEqual(after, { baselineRegistrations: 2663, accessRegistrations: 2703, reviewedAdditions: 40 });
  const pages = stockSummaryReview.sourceChanges.map(({ path, previousBlobSha }) => ({
    path,
    blobSha: previousBlobSha,
  }));
  stockSummaryDelta.apply(lock, reconciliation, [pages]);
  assert.deepEqual(lock.sources, stockSummaryReview.sources);
  assert.deepEqual([reconciliation.baselineRegistrations, reconciliation.accessRegistrations], [2666, 2706]);
  assert.deepEqual(
    pages.map((page) => page.blobSha),
    stockSummaryReview.sourceChanges.map((change) => change.blobSha)
  );
});

test("any other administration route, guard or enabled action is refused", () => {
  const refuses = (edit, read = readBeforeStockSummary) =>
    assert.throws(() => verifyConnectorAdministrationDelta({ ...administrationReview, ...edit }, splitVouchers, read));
  refuses({ enabled: true });
  refuses({ ids: administrationReview.ids.slice(1) });
  refuses({}, (file) => readBeforeStockSummary(file).replace("requirePasswordToOpen > ", ""));
});

test("the stock report stays a page for people: read-only and with its own guards", () => {
  const refuses = (edit, read = readErp) =>
    assert.throws(() =>
      verifyStockSummaryDelta({ ...stockSummaryReview, ...edit }, [administrationReview, splitVouchers], read)
    );
  refuses({ enabled: true });
  refuses({ additions: stockSummaryReview.additions.slice(1) });
  refuses({ sourceChanges: [] });
  refuses({}, (file) => readErp(file).replace("stock-summary-profitability/detail", "stock-summary-profitability/all"));
});

test("pending bales and saved proforma drafts stay outside the connector, with their own guards", () => {
  const lock = { sources: structuredClone(stockSummaryReview.sources) };
  const reconciliation = { ...structuredClone(lock), baselineRegistrations: 2666, accessRegistrations: 2706 };
  pendingBalesDelta.apply(lock, reconciliation);
  assert.deepEqual(lock.sources, pendingBalesReview.sources);
  assert.deepEqual([reconciliation.baselineRegistrations, reconciliation.accessRegistrations], [2669, 2709]);
  const refuses = (edit, read = readNow) =>
    assert.throws(() => verifyPendingBales({ ...pendingBalesReview, ...edit }, read));
  refuses({ enabled: true });
  refuses({ additions: pendingBalesReview.additions.slice(1) });
  refuses({}, (file) => readNow(file).replace("stock-entry/pending", "stock-entry/waiting"));
});

const aiChange = (path, from, to) => ({ path, previousBlobSha: from.repeat(40), blobSha: to.repeat(40) });
const aiDates = {
  enabled: false,
  sourceChanges: [aiChange("server/aiAgentTools.ts", "a", "b"), aiChange("server/aiTools.ts", "c", "d")],
};
const aiEvidence = () => aiDates.sourceChanges.map(({ path, previousBlobSha }) => ({ path, blobSha: previousBlobSha }));

test("the AI assistant's dates move only its two reviewed sources", () => {
  const sources = aiEvidence();
  verifyAiAssistantDates(aiDates).apply(sources);
  assert.deepEqual(
    sources.map((source) => source.blobSha),
    aiDates.sourceChanges.map((reviewed) => reviewed.blobSha)
  );
});

test("another source, an enabled tool or unreviewed earlier bytes are refused", () => {
  assert.throws(() => verifyAiAssistantDates({ ...aiDates, enabled: true }));
  const extra = [...aiDates.sourceChanges, aiChange("server/routes.ts", "e", "f")];
  assert.throws(() => verifyAiAssistantDates({ ...aiDates, sourceChanges: extra }));
  const drifted = aiEvidence();
  drifted[0].blobSha = "0".repeat(40);
  assert.throws(() => verifyAiAssistantDates(aiDates).apply(drifted));
});
