import { GoldenCoastPhase2SetupError } from "../../accounting/golden-coast-accounts/goldenCoastAccounts";
import { GoldenCoastPhase13IntercompanyError } from "../../accounting/golden-coast/goldenCoastIntercompany";
import { GoldenCoastSetupRouteError } from "./spGoldenCoastSetupRoutesResolveCompanyPair";
import { z } from "zod";
import type { RequestSchemas } from "../../../lib/validateRequest";
import { numberish, spWriteFields } from "../../../routes/sp/request-schemas/spRequestSchemas";
import { knownError, knownErrorReply } from "../../../lib/knownErrorReply";

export const replyToKnownError = knownErrorReply([
  knownError(GoldenCoastSetupRouteError),
  knownError(GoldenCoastPhase2SetupError, { status: 400, code: "GC_PHASE2_SETUP_INVALID" }),
  knownError(GoldenCoastPhase13IntercompanyError, { status: 409, code: "GC_PHASE13_INTERCOMPANY_INVALID" }),
]);

export const goldenCoastSetupInput = {
  body: z.strictObject({
    ...spWriteFields,
    // Read by the company scope stage, which verifies HADI membership.
    targetCompanyId: numberish.optional(),
  }),
} satisfies RequestSchemas;
