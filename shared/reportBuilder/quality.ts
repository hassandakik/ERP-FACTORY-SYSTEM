import {z} from "zod";
export const REPORT_QUALITY_VERSION=1;
const digest=z.string().regex(/^[a-f0-9]{64}$/);
export const qualityEvidenceSchema=z.strictObject({
  version:z.literal(REPORT_QUALITY_VERSION),definitionSha256:digest,snapshotSha256:digest.nullable(),
  artifactSha256:digest,checkedCells:z.number().int().min(1).max(250000),
  checkedDatasets:z.number().int().min(0).max(64),warningCount:z.number().int().min(0).max(128),
});
export type QualityEvidence=z.output<typeof qualityEvidenceSchema>;
/** Only evidence persisted by the mandatory server-side gate is authoritative.
 * This schema is not an API input and is not an independent signature. */
export function qualityMatches(metadata:Record<string,unknown>,artifactSha256:string):boolean{
  const parsed=qualityEvidenceSchema.safeParse(metadata.quality);
  const capture=metadata.capture;
  const snapshotSha256=capture&&typeof capture==="object"&&"sha256" in capture?capture.sha256:null;
  if(capture!==null&&(!capture||typeof capture!=="object"||typeof snapshotSha256!=="string"))return false;
  return parsed.success&&parsed.data.artifactSha256===artifactSha256&&metadata.artifactSha256===artifactSha256&&
    parsed.data.definitionSha256===metadata.definitionSha256&&parsed.data.snapshotSha256===snapshotSha256;
}
