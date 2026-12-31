import assert from "node:assert/strict";
import test from "node:test";
import { verifyConnectorAdministrationDelta, verifySplitVoucherDelta } from "../scripts/lib/hmd-connector-contract.mjs";
import { administrationDelta, administrationReview, readErp } from "./helpers/hmdConnectorLaterReviews.mjs";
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
});

test("any other administration route, guard or enabled action is refused", () => {
  const refuses = (edit, read = readErp) =>
    assert.throws(() => verifyConnectorAdministrationDelta({ ...administrationReview, ...edit }, splitVouchers, read));
  refuses({ enabled: true });
  refuses({ ids: administrationReview.ids.slice(1) });
  refuses({}, (file) => readErp(file).replace("requirePasswordToOpen > ", ""));
});
