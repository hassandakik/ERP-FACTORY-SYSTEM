import { z } from "zod";
export const REPORT_QUALITY_VERSION = 1;
const digest = z.string().regex(/^[a-f0-9]{64}$/);
export const qualityEvidenceSchema = z.strictObject({
  version: z.literal(REPORT_QUALITY_VERSION),
  definitionSha256: digest,
  snapshotSha256: digest.nullable(),
  artifactSha256: digest,
  checkedCells: z.number().int().min(1).max(250000),
  checkedDatasets: z.number().int().min(0).max(64),
  warningCount: z.number().int().min(0).max(128),
});
export type QualityEvidence = z.output<typeof qualityEvidenceSchema>;
/** Only evidence persisted by the mandatory server-side gate is authoritative.
 * This schema is not an API input and is not an independent signature. */
export function qualityMatches(metadata: Record<string, unknown>, artifactSha256: string): boolean {
  const parsed = qualityEvidenceSchema.safeParse(metadata.quality);
  const snapshotSha256 = captureSnapshotSha256(metadata.capture);
  if (snapshotSha256 === undefined) return false;
  return (
    parsed.success &&
    parsed.data.artifactSha256 === artifactSha256 &&
    metadata.artifactSha256 === artifactSha256 &&
    parsed.data.definitionSha256 === metadata.definitionSha256 &&
    parsed.data.snapshotSha256 === snapshotSha256
  );
}

/** The stored capture digest: null for a run without a capture, undefined when the capture is malformed. */
function captureSnapshotSha256(capture: unknown): string | null | undefined {
  if (capture === null) return null;
  if (!capture || typeof capture !== "object" || !("sha256" in capture)) return undefined;
  return typeof capture.sha256 === "string" ? capture.sha256 : undefined;
}

export interface PublicationPreviewInput {
  templateId: string;
  versionId: string;
  previewRunId: string;
  definitionSha256: string;
  acknowledgeWarnings: boolean;
}
export const PUBLICATION_PREVIEW_MAX_AGE_MS = 24 * 60 * 60 * 1000;
interface PublicationPreviewRun {
  mode: string;
  state: string;
  principalUserId: string;
  templateId: string;
  versionId: string;
  finishedAt: Date | null;
  metadata: Record<string, unknown>;
}
type PublicationPreviewExpectation = PublicationPreviewInput & { actorId: string };

function previewRunMatches(input: PublicationPreviewRun, expected: PublicationPreviewExpectation): boolean {
  return (
    input.mode === "preview" &&
    input.state === "blocked" &&
    input.principalUserId === expected.actorId &&
    input.templateId === expected.templateId &&
    input.versionId === expected.versionId
  );
}

function previewFinishedRecently(finishedAt: Date | null, now: Date): boolean {
  return !!finishedAt && finishedAt <= now && now.getTime() - finishedAt.getTime() < PUBLICATION_PREVIEW_MAX_AGE_MS;
}

export function publicationPreviewEligible(
  input: PublicationPreviewRun,
  expected: PublicationPreviewExpectation,
  now: Date
): boolean {
  const quality = qualityEvidenceSchema.safeParse(input.metadata.quality);
  return (
    previewRunMatches(input, expected) &&
    previewFinishedRecently(input.finishedAt, now) &&
    input.metadata.previewReady === true &&
    input.metadata.definitionSha256 === expected.definitionSha256 &&
    quality.success &&
    qualityMatches(input.metadata, quality.data.artifactSha256) &&
    (quality.data.warningCount === 0 || expected.acknowledgeWarnings)
  );
}
