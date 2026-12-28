/** The Containers OTW cards that narrow the list, and which containers each one counts. */
export const GIT_CONTAINER_CARDS = [
  "atSea",
  "atPort",
  "leftDar",
  "inTransit",
  "arrived",
  "delayed",
  "overdue",
] as const;

export type GitContainerCard = (typeof GIT_CONTAINER_CARDS)[number];

interface CardContainer {
  status: string;
  daysDelayed: number | null;
  isOverdue: boolean;
}

const COUNTS: Record<GitContainerCard, (row: CardContainer) => boolean> = {
  atSea: (row) => row.status === "OTW" || row.status === "Sea",
  atPort: (row) => row.status === "At Port",
  leftDar: (row) => row.status === "Left Dar",
  inTransit: (row) => row.status === "At Border" || row.status === "In Transit",
  arrived: (row) => row.status === "Arrived",
  delayed: (row) => row.daysDelayed !== null && row.daysDelayed > 0,
  overdue: (row) => row.isOverdue,
};

/** The containers a card counts. Any other value keeps every row, like the list's other filters. */
export function rowsForGitCard<T extends CardContainer>(rows: T[], card: unknown): T[] {
  const known = GIT_CONTAINER_CARDS.find((name) => name === card);
  return known ? rows.filter(COUNTS[known]) : rows;
}
