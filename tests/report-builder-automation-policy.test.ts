import { it } from "vitest";
import { cases } from "./helpers/reportAutomationPolicyCases";
for (const [name, run] of cases) it(name, run);
