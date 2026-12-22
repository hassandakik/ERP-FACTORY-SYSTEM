import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("Daybook voucher filters never include bare payload field names", () => {
  const source = readFileSync(new URL("../server/routes/voucher/daybookPaginationQueries.ts", import.meta.url), "utf8");
  const body = source.match(/export function daybookVoucherConditions\b[\s\S]*?\n}/)?.[0];
  assert.ok(body);
  assert.match(body, /v\.company_id = \$1/);
  assert.match(body, /v\.deleted_at IS NULL/);
  assert.doesNotMatch(body, /^\s*["'][a-zA-Z_]\w*["'],?\s*$/m);
});
