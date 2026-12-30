import { tonePillClass, type ColorTone } from "@/lib/statusColors";

/** The coloured circle with initials shown for a person, company or supplier without a photo. */
const AVATAR_TONES: readonly ColorTone[] = ["blue", "purple", "emerald", "amber", "rose", "cyan", "indigo", "teal"];

/** Always the same colour for the same name. */
export function avatarColor(name: string): string {
  let hash = 0;
  for (const letter of name) hash = letter.charCodeAt(0) + ((hash << 5) - hash);
  return tonePillClass(AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length]);
}

/** The first letters of the first two words. */
export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase();
}
