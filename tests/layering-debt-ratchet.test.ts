import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { compare, measure } from "../scripts/audit-layering-debt-ratchet.mjs";
import { readRatchet } from "../scripts/lib/ratchets.mjs";

const VI = "vi";
const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

function fixture(files: Record<string, string>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "layering-debt-"));
  roots.push(root);
  for (const [file, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), text);
  }
  return root;
}

describe("layering debt ratchet", () => {
  it("counts raw fetch, direct db imports and vi.mock, ignoring comments, tests and look-alikes", () => {
    const root = fixture({
      "client/src/pages/A.tsx": 'await fetch("/api/a");\n// fetch("/api/old")\nqueryClient.fetch(x);\nrefetch();\n',
      "client/src/pages/A.test.tsx": 'fetch("/api/a");\n',
      "client/src/lib/api.ts": 'fetch("/api/a");\n',
      "server/routes/x/direct.ts": 'import { db } from "../../db";\n',
      "server/routes/x/service.ts": 'import { listThings } from "../../services/things";\n',
      "server/routes/x/local.ts": 'import { db } from "./db";\n',
      // Built at run time so this file does not count against the ratchet itself.
      "tests/a.test.ts": [`${VI}.mock("../server/db");`, `${VI}.doMock("x");`, `/* ${VI}.mock("y") */`].join("\n"),
    });
    expect(measure(root)).toEqual({
      "raw-fetch": { "client/src/pages/A.tsx": 1 },
      "route-db": { "server/routes/x/direct.ts": 1 },
      "vi-mock": { "tests/a.test.ts": 2 },
      "route-step-chain": {},
      "route-business-logic": {},
    });
  });

  it("counts step-chained route files and route files that write to the database", () => {
    const root = fixture({
      "server/routes/x/step.ts": "export async function loadStep(req, res) {\n  return { done: true as const, value: res.json({}) };\n}\n",
      "server/routes/x/handler.ts": "const s1 = await loadStep(req, res);\nif (s1.done) return s1.value;\n",
      "server/routes/x/writes.ts": "await db\n  .insert(things)\n  .values(row);\n",
      "server/routes/x/tx.ts": "await db.transaction(async (tx) => tx.update(things).set({}));\n",
      "server/routes/x/thin.ts": 'app.delete("/api/x", h);\nmap.delete(1);\n// db.insert(x)\nconst r = await updateThing(input);\n',
      "server/routes/x/writes.test.ts": "await db.insert(things);\n",
      "server/services/x.ts": "await db.insert(things);\n",
    });
    const result = measure(root);
    expect(result["route-step-chain"]).toEqual({ "server/routes/x/handler.ts": 1, "server/routes/x/step.ts": 1 });
    expect(result["route-business-logic"]).toEqual({ "server/routes/x/tx.ts": 1, "server/routes/x/writes.ts": 1 });
  });

  it("fails a rise or a new file and reports a fall as a drawdown", () => {
    const baseline = { "raw-fetch": { "a.tsx": 2, "b.tsx": 1 }, "route-db": {}, "vi-mock": {} };
    const actual = { "raw-fetch": { "a.tsx": 3, "c.tsx": 1 }, "route-db": {}, "vi-mock": {} };
    const { regressions, drawdowns } = compare(baseline, actual);
    expect(regressions).toEqual([
      { check: "raw-fetch", file: "a.tsx", baseline: 2, actual: 3 },
      { check: "raw-fetch", file: "c.tsx", baseline: 0, actual: 1 },
    ]);
    expect(drawdowns).toEqual([{ check: "raw-fetch", file: "b.tsx", baseline: 1, actual: 0 }]);
  });

  it("holds the committed tree at or below the committed baseline", () => {
    const { baseline } = readRatchet("layering-debt-ratchet") as { baseline: Record<string, Record<string, number>> };
    expect(compare(baseline, measure()).regressions).toEqual([]);
  });
});
