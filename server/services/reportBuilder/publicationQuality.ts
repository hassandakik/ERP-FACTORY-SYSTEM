import {and,eq} from "drizzle-orm";
import type {DatabaseOrTransaction} from "../../db";
import {reportRuns,reportArtifacts,reportRunValidations} from "@shared/schema";
import {qualityEvidenceSchema,qualityMatches} from "@shared/reportBuilder/quality";
import {TemplateError,type TemplateContext} from "./templateAccess";
export interface PublicationPreviewInput {
  templateId:string;versionId:string;previewRunId:string;definitionSha256:string;acknowledgeWarnings:boolean;
}
export const PUBLICATION_PREVIEW_MAX_AGE_MS=24*60*60*1000;
export function publicationPreviewEligible(input:{mode:string;state:string;principalUserId:string;templateId:string;versionId:string;finishedAt:Date|null;metadata:Record<string,unknown>},
  expected:PublicationPreviewInput&{actorId:string},now:Date):boolean{
  const quality=qualityEvidenceSchema.safeParse(input.metadata.quality);
  return input.mode==="preview"&&input.state==="blocked"&&input.principalUserId===expected.actorId&&input.templateId===expected.templateId&&input.versionId===expected.versionId&&
    !!input.finishedAt&&input.finishedAt<=now&&now.getTime()-input.finishedAt.getTime()<PUBLICATION_PREVIEW_MAX_AGE_MS&&input.metadata.previewReady===true&&
    input.metadata.definitionSha256===expected.definitionSha256&&quality.success&&qualityMatches(input.metadata,quality.data.artifactSha256)&&
    (quality.data.warningCount===0||expected.acknowledgeWarnings);
}
/** Final transaction rechecks the same persisted preview under row locks.
 * Call after the parent template lock; no filesystem/network work here.
 */
export async function readPublicationEvidence(tx:DatabaseOrTransaction,context:TemplateContext,input:PublicationPreviewInput,lock=false){
  const unavailable=():never=>{throw new TemplateError("NOT_READY","A current validated preview of this draft is required");};
  const query=tx.select().from(reportRuns).where(and(eq(reportRuns.companyId,context.companyId),eq(reportRuns.id,input.previewRunId))).limit(1);
  const [run]=await (lock?query.for("update"):query);
  const now=new Date();
  if(!run||!run.artifactId||!publicationPreviewEligible({...run,metadata:run.snapshotMetadata},{...input,actorId:context.actorId},now))return unavailable();
  const artifactQuery=tx.select().from(reportArtifacts).where(and(eq(reportArtifacts.companyId,context.companyId),eq(reportArtifacts.id,run.artifactId))).limit(1);
  const [artifact]=await (lock?artifactQuery.for("update"):artifactQuery);
  if(!artifact||artifact.kind!=="generated"||artifact.deletedAt||!artifact.expiresAt||artifact.expiresAt<=now||
    artifact.sha256!==run.snapshotMetadata.artifactSha256||typeof context.grant.canUseArtifact!=="function"||
    await context.grant.canUseArtifact(context.companyId,artifact.id)!==true)return unavailable();
  const validations=await tx.select({code:reportRunValidations.code,severity:reportRunValidations.severity}).from(reportRunValidations).where(and(eq(reportRunValidations.companyId,context.companyId),eq(reportRunValidations.runId,run.id))).limit(132);
  const quality=qualityEvidenceSchema.parse(run.snapshotMetadata.quality);
  if(validations.length>=132||validations.some(v=>v.severity==="error")||
    validations.filter(v=>v.code==="QUALITY_GATE_PASSED"&&v.severity==="pass").length!==1||
    validations.filter(v=>v.severity==="warning"&&v.code!=="PREVIEW_NOT_APPROVED_FOR_DELIVERY").length!==quality.warningCount)return unavailable();
  return {runId:run.id,artifactId:artifact.id,artifactSha256:artifact.sha256,quality,reportingDate:String(run.snapshotMetadata.reportingDate),timezone:run.timezone};
}
