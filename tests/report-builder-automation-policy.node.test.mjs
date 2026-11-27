import { test } from "node:test";
import { cases } from "./helpers/reportAutomationPolicyCases.ts";
for (const [name, run] of cases) test(name, run);
