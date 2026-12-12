import { z } from "zod";
import { BASELINE_METADATA_BYTES, baselineComparisonSchema } from "@shared/reportBuilder/baselineCommands";
import { REPORT_OUTPUT_LIMITS } from "@shared/reportBuilder/generationCommands";
import { TemplateError } from "../../services/reportBuilder/templateAccess";
export const baselineEnvelopeSchema = z
  .instanceof(Buffer)
  .refine((b) => b.length > 4 && b.length <= 4 + BASELINE_METADATA_BYTES + REPORT_OUTPUT_LIMITS.bytes);
export function decodeBaselineEnvelope(body: Buffer) {
  const invalid = (): never => {
    throw new TemplateError("INVALID_REQUEST", "Invalid baseline upload envelope");
  };
  if (!baselineEnvelopeSchema.safeParse(body).success) return invalid();
  const length = body.readUInt32BE(0);
  if (
    length < 2 ||
    length > BASELINE_METADATA_BYTES ||
    4 + length >= body.length ||
    body.length - 4 - length > REPORT_OUTPUT_LIMITS.bytes
  )
    return invalid();
  let metadata: unknown;
  try {
    metadata = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body.subarray(4, 4 + length)));
  } catch {
    return invalid();
  }
  const parsed = baselineComparisonSchema.safeParse(metadata);
  if (!parsed.success) return invalid();
  return { command: parsed.data, bytes: body.subarray(4 + length) };
}
