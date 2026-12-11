import { afterEach, describe, expect, it } from "vitest";
import { retailSackActivationSummary } from "../server/startup/logRetailSackActivation";

const FLAGS = [
  "RETAIL_SACK_CONFIRMATION_ENABLED",
  "RETAIL_SACK_SUBMISSION_ENABLED",
  "RETAIL_SACK_OFFLOAD_ENABLED",
  "RETAIL_SACK_REVERSAL_ENABLED",
  "RETAIL_SACK_PAIRED_PAYMENT_ENABLED",
] as const;
const saved = Object.fromEntries(FLAGS.map((name) => [name, process.env[name]]));

afterEach(() => {
  for (const name of FLAGS) {
    if (saved[name] === undefined) delete process.env[name];
    else process.env[name] = saved[name];
  }
});

describe("retail sack activation summary", () => {
  it("reports every operation off unless its setting is exactly true", () => {
    for (const name of FLAGS) delete process.env[name];
    process.env.RETAIL_SACK_OFFLOAD_ENABLED = "TRUE";
    expect(retailSackActivationSummary()).toBe(
      "confirmation=off submission=off offload=off reversal=off pairedPayment=off"
    );
  });

  it("reports each enabled operation from its own setting", () => {
    for (const name of FLAGS) process.env[name] = "true";
    process.env.RETAIL_SACK_REVERSAL_ENABLED = "false";
    expect(retailSackActivationSummary()).toBe(
      "confirmation=on submission=on offload=on reversal=off pairedPayment=on"
    );
  });
});
