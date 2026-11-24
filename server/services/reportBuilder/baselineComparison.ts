import Decimal from "decimal.js";
import {baselineComparisonSchema,type BaselineComparisonCommand,type BaselineComparisonResult,type BaselineCheckResult} from "@shared/reportBuilder/baselineCommands";
import {artifactDigest,type ReportPrivateStore} from "./generatedArtifact";
import {loadReadableRun,type ReportRunGrant} from "./runAccess";
import {downloadGeneratedReport} from "./reportRunRead";
import {readBaselineCells,baselineCell} from "./baselineWorkbook";
import {TemplateError,parseCommand} from "./templateAccess";
const D=Decimal.clone({precision:100});
export function compareBaselineWorkbooks(command:BaselineComparisonCommand,original:Buffer,generated:Buffer):BaselineComparisonResult{
  const source=readBaselineCells(original,command.checks.map(c=>c.original));
  const target=readBaselineCells(generated,command.checks.map(c=>c.generated));
  const counts={match:0,difference:0,unavailable:0};
  const checks:BaselineCheckResult[]=command.checks.map(check=>{
    const a=baselineCell(source,check.original),b=baselineCell(target,check.generated);
    const difference=a.state==="numeric"&&b.state==="numeric"&&!b.formula?new D(b.value!).minus(a.value!):null;
    const state=difference===null?"unavailable":difference.abs().lte(check.tolerance)?"match":"difference";
    counts[state]++;
    return {key:check.key,state,unit:check.unit,tolerance:check.tolerance,originalState:a.state,generatedState:b.state,
      originalWasFormula:a.formula,originalValue:a.value,generatedValue:b.value,difference:difference?.toFixed()??null};
  });
  return {runId:command.runId,originalSha256:artifactDigest(original),artifactSha256:artifactDigest(generated),reportingDate:command.reportingDate,timezone:command.timezone,counts,checks,basis:"stored-excel-values-no-recalculation"};
}
/** Compare an explicit original baseline against the authorized immutable
 * artifact, never run original formulas or attach/upload original contents.
 */
export async function compareOriginalReport(input:unknown,original:Buffer,grant:ReportRunGrant,store:ReportPrivateStore){
  const command=parseCommand(baselineComparisonSchema,input);
  const loaded=await loadReadableRun(command.runId,grant,true);
  if(loaded.run.snapshotMetadata.reportingDate!==command.reportingDate||loaded.run.timezone!==command.timezone)throw new TemplateError("CONFLICT","Baseline date or timezone differs from run");
  const file=await downloadGeneratedReport({runId:command.runId},grant,store);
  const result=compareBaselineWorkbooks(command,original,file.bytes);
  const fresh=await loadReadableRun(command.runId,grant,true);
  if(fresh.artifact.sha256!==result.artifactSha256||fresh.context.actorId!==loaded.context.actorId||fresh.context.companyId!==loaded.context.companyId)throw new TemplateError("FORBIDDEN","Comparison scope changed");
  return result;
}
