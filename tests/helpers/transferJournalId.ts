/** Lifecycle results carry `journalId` only for actions that post; absent means no journal. */
export function journalIdOf(result: object): number | null | undefined {
  return "journalId" in result ? (result.journalId as number | null | undefined) : undefined;
}
