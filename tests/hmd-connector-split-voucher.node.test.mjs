import assert from "node:assert/strict";
import test from "node:test";
import { verifySplitVoucherDelta } from "../scripts/lib/hmd-connector-contract.mjs";
import {
  beforeSplitVouchers,
  readRepositoryFile,
  splitVoucherDelta,
  splitVoucherReview,
} from "./helpers/hmdSplitVoucherReview.mjs";

test("split voucher review counts exactly its three routes", () => {
  const lock = { sources: structuredClone(beforeSplitVouchers.sources) };
  const reconciliation = {
    sources: structuredClone(beforeSplitVouchers.sources),
    baselineRegistrations: 2660,
    accessRegistrations: 2697,
  };
  splitVoucherDelta.apply(lock, reconciliation);
  assert.deepEqual(lock.sources, splitVoucherReview.sources);
  assert.deepEqual(reconciliation, {
    sources: splitVoucherReview.sources,
    baselineRegistrations: 2663,
    accessRegistrations: 2700,
  });
});

test("split voucher review refuses an enabled tool, another route or a changed guard", () => {
  const refuses = (change, read = readRepositoryFile) => {
    const review = structuredClone(splitVoucherReview);
    change(review);
    assert.throws(() => verifySplitVoucherDelta(review, [beforeSplitVouchers], read));
  };
  refuses((review) => (review.enabled = true));
  refuses((review) => review.additions.push("GET /api/users#1"));
  refuses((review) => (review.base = "a".repeat(40)));
  refuses(
    () => undefined,
    (file) => readRepositoryFile(file).replace("requireNonPOS", "unverifiedGuard")
  );
});
