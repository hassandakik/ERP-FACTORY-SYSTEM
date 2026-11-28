import type { Express, Request, Response } from "express";
import { requireAuth } from "../../../auth";
import { validateRequest, validatedInput, type RequestSchemas } from "../../../lib/validateRequest";
import { refSacReportFilters } from "@shared/factoryRefSacReports";
import { loadRefSacReport } from "../../../services/factory/refSacReport";
import { masterBaleRouteFailure } from "../masterBaleRouteContext";

const input = { query:refSacReportFilters } satisfies RequestSchemas;

async function sendReport(req:Request,res:Response,includeSales:boolean) {
  try {
    const {query}=validatedInput(req,input);
    const report=await loadRefSacReport(req,query,includeSales);
    res.set("Cache-Control","private, no-store");
    return res.json(report);
  } catch(error) {
    return masterBaleRouteFailure(res,error);
  }
}

export function registerRefSacReportRoutes(app:Express) {
  app.get("/api/factory/stock-query-report/ref-sacs",requireAuth,validateRequest(input),(req,res)=>sendReport(req,res,true));
  app.get("/api/factory/location-inventory/ref-sacs/report",requireAuth,validateRequest(input),(req,res)=>sendReport(req,res,false));
}
