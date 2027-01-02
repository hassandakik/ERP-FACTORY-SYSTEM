import assert from "node:assert/strict";
import { applySourceChanges } from "./hmd-connector-contract.mjs";

const SOURCES = ["server/aiAgentTools.ts", "server/aiTools.ts"];

/** The AI assistant's default dates follow the company's business day; its tools, inputs and access stay as reviewed. */
export function verifyAiAssistantDates(review) {
  assert.equal(review.enabled, false);
  assert.deepEqual(
    review.sourceChanges.map((change) => change.path),
    SOURCES
  );
  return { apply: (...evidence) => applySourceChanges(review.sourceChanges, evidence) };
}
