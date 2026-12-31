import assert from "node:assert/strict";
import test from "node:test";
import { verifyConnectorAdministrationDelta, verifySplitVoucherDelta } from "../scripts/lib/hmd-connector-contract.mjs";
import {
  administrationDelta,
  administrationReview,
  beforeLaterReviews,
  readErp,
  splitVoucherDelta,
  splitVoucherReview,
} from "./helpers/hmdConnectorLaterReviews.mjs";

test("split voucher plans and the connector's own switch stay outside the connector", () => {
  const lock = { sources: structuredClone(beforeLaterReviews.sources) };
  const counts = { baselineRegistrations: 2660, accessRegistrations: 2697, reviewedAdditions: 37 };
  const reconciliation = { ...structuredClone(lock), ...counts };
  splitVoucherDelta.apply(lock, reconciliation);
  assert.deepEqual(lock.sources, splitVoucherReview.sources);
  administrationDelta.apply(lock, reconciliation);
  assert.deepEqual(lock.sources, [splitVoucherReview.sources[0], administrationReview.sources[0]]);
  const { sources, ...after } = reconciliation;
  assert.deepEqual(sources, lock.sources);
  assert.deepEqual(after, { baselineRegistrations: 2663, accessRegistrations: 2703, reviewedAdditions: 40 });
});

test("any other administration route, guard or enabled action is refused", () => {
  const refuses = (edit, read = readErp) =>
    assert.throws(() =>
      verifyConnectorAdministrationDelta({ ...administrationReview, ...edit }, splitVoucherReview, read)
    );
  refuses({ enabled: true });
  refuses({ ids: administrationReview.ids.slice(1) });
  refuses({}, (file) => readErp(file).replace("requirePasswordToOpen > ", ""));
});

test("any other split voucher route or enabled action is refused", () => {
  const refuses = (edit) =>
    assert.throws(() =>
      verifySplitVoucherDelta({ ...splitVoucherReview, ...edit }, [beforeLaterReviews], administrationDelta.read)
    );
  refuses({ enabled: true });
  refuses({ additions: splitVoucherReview.additions.slice(1) });
});
