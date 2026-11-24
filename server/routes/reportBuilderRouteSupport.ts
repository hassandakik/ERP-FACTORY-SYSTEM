import type {RequestHandler,Response} from "express";
import {z} from "zod";
import {makeReportApiGrant,type ReportApiGrant} from "../services/reportBuilder/reportGrant";
import {TemplateError} from "../services/reportBuilder/templateAccess";
import {ReportSourceError} from "@shared/reportBuilder/dataSources";
import {WorksheetLayoutError} from "@shared/reportBuilder/worksheetLayout";
import {ReportImportError} from "../services/reportBuilder/importLimits";
import {REPORT_OUTPUT_LIMITS} from "@shared/reportBuilder/generationCommands";
import {accountSearchSchema} from "@shared/reportBuilder/accountGroups";
import {searchReportAccounts} from "../services/reportBuilder/accountPicker";
import {accountCursor,readAccountCursor} from "../services/reportBuilder/reportApiCursor";
import {getDatabaseScopeRuntimeContext} from "../services/security/databaseScopeRuntimeContext";
import {pilotActorEnabled} from "../services/reportBuilder/pilotPolicy";
const active=new Set<string>();
const rate=new Map<string,{start:number;count:number}>();
const MAX_ACTIVE=2,WINDOW=60000,MAX_REQUESTS=60;
function rateAllowed(key:string){
  const now=Date.now();
  for(const [k,v] of rate)if(now-v.start>=WINDOW)rate.delete(k);
  if(!rate.has(key)&&rate.size>=1000)return false;
  const slot=rate.get(key)??{start:now,count:0};slot.count++;rate.set(key,slot);
  return slot.count<=MAX_REQUESTS;
}
export function reportAction<T extends z.ZodType>(schema:T,action:(input:z.output<T>,grant:ReportApiGrant,res:Response)=>Promise<unknown>):RequestHandler{
  return async function reportAction(req,res){
    res.set({"Cache-Control":"private, no-store","Pragma":"no-cache","X-Content-Type-Options":"nosniff"});
    const actor=req.session?.userId,scope=getDatabaseScopeRuntimeContext();
    if(!actor||!pilotActorEnabled(actor)||!scope||scope.kind!=="tenant"||!req.routeAccess){res.status(404).json({code:"REPORT_BUILDER_UNAVAILABLE"});return;}
    const key=actor+":"+scope.companyId;
    if(active.size>=MAX_ACTIVE||active.has(key)||!rateAllowed(key)){res.status(429).json({code:"REPORT_BUILDER_BUSY"});return;}
    active.add(key);
    try{
      const grant=await makeReportApiGrant(actor,scope.companyId);
      const input=schema.parse(req.body.input);
      const result=await action(input,grant,res);
      if(!res.headersSent)res.json(result??null);
    }catch(error){
      if(res.headersSent)return;
      const known=error instanceof TemplateError||error instanceof ReportSourceError||error instanceof WorksheetLayoutError||error instanceof ReportImportError;
      const code=known?error.code:"REPORT_BUILDER_FAILED";
      const status=code==="FORBIDDEN"?403:code==="NOT_FOUND"?404:code==="CONFLICT"||code==="ARCHIVED"||code==="NOT_READY"?409:known||error instanceof z.ZodError?400:500;
      res.status(status).json({code,message:"Report Builder request could not be completed."});
    }finally{active.delete(key);}
  };
}
export const uploadSchema=z.strictObject({name:z.string().trim().min(1).max(200),retentionDays:z.number().int().min(1).max(3650).default(365),base64:z.string().min(4).max(Math.ceil(REPORT_OUTPUT_LIMITS.bytes/3)*4)});
export function decodeWorkbook(encoded:string){
  if(!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)||encoded.length%4)throw new TemplateError("INVALID_REQUEST","Invalid workbook encoding");
  const bytes=Buffer.from(encoded,"base64");
  if(bytes.length>REPORT_OUTPUT_LIMITS.bytes||bytes.toString("base64")!==encoded)throw new TemplateError("LIMIT","Invalid workbook upload");
  return bytes;
}
export const searchSchema=accountSearchSchema.omit({after:true}).extend({cursor:z.string().max(2048).nullable().default(null)}).strict();
export async function searchWithCursor(input:z.output<typeof searchSchema>,grant:ReportApiGrant){
  const scope=getDatabaseScopeRuntimeContext(),secret=process.env.SESSION_SECRET;
  if(!scope||scope.kind!=="tenant"||!secret||secret.length<16)throw new TemplateError("NOT_READY","Account cursor unavailable");
  const {cursor,...selection}=input;
  const identity={actor:grant.actorId,owner:scope.companyId,...selection};
  const page=await searchReportAccounts({...selection,after:readAccountCursor(secret,identity,cursor)},grant);
  return {items:page.items,next:page.next===null?null:accountCursor(secret,identity,page.next)};
}
