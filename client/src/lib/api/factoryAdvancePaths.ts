/** Lists of advances to factory workers, beyond the entries in `API.factory` (one place, so keys match URLs). */
export const FACTORY_ADVANCE_PATHS = {
  list: "/api/factory/advances",
  unvouchered: "/api/factory/advances/unvouchered",
} as const;
