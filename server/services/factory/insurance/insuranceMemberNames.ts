import { insuranceMembers } from "@shared/schema";
import { normalizedMemberName } from "./factoryInsuranceHelpers";

/** Groups the members by normalized name and refuses a company whose data has the same name twice. */
export function indexMembersByName(existingRows: (typeof insuranceMembers.$inferSelect)[]) {
  const existingByName = new Map<string, typeof existingRows>();
  for (const member of existingRows) {
    const key = normalizedMemberName(member.name);
    const resolveExistingNameKeyMember = () => existingByName.set(key, [...(existingByName.get(key) ?? []), member]);
    resolveExistingNameKeyMember();
  }
  for (const [name, matches] of existingByName) {
    if (matches.length > 1) {
      throw new Error(`Existing Insurance data has duplicate member name "${name}". Resolve it before importing.`);
    }
  }
  return existingByName;
}
