import { describe, expect, it } from "vitest";
import { GIT_CONTAINER_CARDS, rowsForGitCard } from "@shared/gitContainerCards";
import { buildGitTableSummary } from "../server/routes/git/gitListingProfiles";

type SummaryRow = Parameters<typeof buildGitTableSummary>[0][number];
const container = (id: number, status: string, fields: Partial<SummaryRow> = {}) =>
  ({ id, status, daysDelayed: null, isOverdue: false, ...fields }) as SummaryRow;

const rows = [
  container(1, "OTW"),
  container(2, "Sea", { daysDelayed: 3 }),
  container(3, "At Port", { daysDelayed: 0 }),
  container(4, "Left Dar", { isOverdue: true }),
  container(5, "At Border"),
  container(6, "In Transit", { daysDelayed: 1, isOverdue: true }),
  container(7, "Arrived"),
];
const ids = (card: unknown) => rowsForGitCard(rows, card).map((row) => row.id);

describe("Containers OTW cards", () => {
  it("lists the containers each card counts", () => {
    expect(Object.fromEntries(GIT_CONTAINER_CARDS.map((card) => [card, ids(card)]))).toEqual({
      atSea: [1, 2],
      atPort: [3],
      leftDar: [4],
      inTransit: [5, 6],
      arrived: [7],
      delayed: [2, 6],
      overdue: [4, 6],
    });
  });

  it("shows as many containers as the number on the card", () => {
    const summary = buildGitTableSummary(rows);
    for (const card of GIT_CONTAINER_CARDS) expect(summary[card], card).toBe(ids(card).length);
  });

  it("keeps every container without a known card", () => {
    for (const card of [undefined, "", "nope", ["atSea"]]) expect(ids(card)).toHaveLength(rows.length);
  });
});
