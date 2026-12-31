import assert from "node:assert/strict";
import test from "node:test";
import { verifyConnectorAdministrationDelta } from "../scripts/lib/hmd-connector-contract.mjs";
import {
  administrationDelta,
  administrationReview,
  beforeAdministrationReview,
  readErp,
} from "./helpers/hmdConnectorAdministration.mjs";

test("the connector's own switch and named people stay outside the connector", () => {
  const lock = { sources: structuredClone(beforeAdministrationReview.sources) };
  const reconciliation = { ...structuredClone(lock), reviewedAdditions: 37, accessRegistrations: 2697 };
  administrationDelta.apply(lock, reconciliation);
  assert.deepEqual(lock.sources, administrationReview.sources);
  assert.deepEqual([reconciliation.reviewedAdditions, reconciliation.accessRegistrations], [40, 2700]);
});

test("any other administration route, guard or enabled action is refused", () => {
  const refuses = (edit, read = readErp) =>
    assert.throws(() =>
      verifyConnectorAdministrationDelta({ ...administrationReview, ...edit }, beforeAdministrationReview, read)
    );
  refuses({ enabled: true });
  refuses({ ids: administrationReview.ids.slice(1) });
  refuses({}, (file) => readErp(file).replace("requirePasswordToOpen > ", ""));
});
