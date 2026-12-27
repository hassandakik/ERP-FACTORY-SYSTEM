import {
  upsertChargeMapping,
  type ChargeCandidate,
} from "../../../services/sp/migration-rehearsal/spMigrationRehearsalCharges";
export async function mapContainerCharges(
  chargeCandidates: ChargeCandidate[],
  context: Omit<Parameters<typeof upsertChargeMapping>[0], "candidate">
) {
  let created = 0,
    mapped = 0,
    review = 0,
    unmapped = 0;
  for (const candidate of chargeCandidates) {
    const result = await upsertChargeMapping({ ...context, candidate });
    if (result.inserted) created++;
    if (result.reviewStatus === "mapped") mapped++;
    else if (result.reviewStatus === "review") review++;
    else unmapped++;
  }
  return { created, mapped, review, unmapped };
}
