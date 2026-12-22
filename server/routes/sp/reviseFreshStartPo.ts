import type { Request } from "express";
import type { z } from "zod";
import { reviseFreshStartPo as revise } from "../../services/sp/reviseFreshStartPo";
import type { freshStartRevision } from "./golden-coast-container-offload/spGoldenCoastContainerOffloadRequestSchemas";

/** Revise an open Fresh Start PO as the signed-in user; the work lives in the service. */
export function reviseFreshStartPo(req: Request, companyId: number, input: z.infer<typeof freshStartRevision>) {
  return revise({ userId: req.session.userId, username: req.session.username }, companyId, input);
}
