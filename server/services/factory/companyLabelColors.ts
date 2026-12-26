import { factoryLabelDesignColors as colors } from "@shared/schema";
import { and, asc, eq, isNotNull } from "drizzle-orm";
import { db, type DatabaseOrTransaction } from "../../db";

const defaults = [
  ["purple", "Purple (#1)", "#5B21B6"],
  ["green", "Green (#2)", "#047857"],
  ["gold", "Gold (#3)", "#B8860B"],
  ["white", "White (#4)", "#F5F5F5"],
  ["red", "Red (#5)", "#B91C1C"],
] as const;

export function companyColor(companyId: number, slug: string) {
  return and(eq(colors.companyId, companyId), eq(colors.slug, slug));
}

export function isDefaultLabelColor(slug: string) {
  return defaults.some(([key]) => key === slug);
}

export async function ensureDefaultLabelColor(companyId: number, slug: string) {
  const index = defaults.findIndex(([key]) => key === slug);
  if (index < 0) return;
  const [, label, colorHex] = defaults[index];
  await db
    .insert(colors)
    .values({ companyId, slug, label, colorHex, sortOrder: index + 1, isDefault: true })
    .onConflictDoNothing({ target: [colors.companyId, colors.slug] });
}

export async function listCompanyLabelColors(companyId: number, executor: DatabaseOrTransaction = db) {
  const stored = await executor
    .select({
      id: colors.id,
      slug: colors.slug,
      label: colors.label,
      colorHex: colors.colorHex,
      sortOrder: colors.sortOrder,
      isDefault: colors.isDefault,
      createdAt: colors.createdAt,
      hasCustom: isNotNull(colors.imageData).as("has_custom"),
      imageUpdatedAt: colors.imageUpdatedAt,
    })
    .from(colors)
    .where(eq(colors.companyId, companyId))
    .orderBy(asc(colors.sortOrder), asc(colors.createdAt));
  const known = new Set(stored.map((row) => row.slug));
  const unset = defaults.flatMap(([slug, label, colorHex], index) =>
    known.has(slug)
      ? []
      : [
          {
            id: -(index + 1),
            slug,
            label,
            colorHex,
            sortOrder: index + 1,
            isDefault: true,
            createdAt: null,
            hasCustom: false,
            imageUpdatedAt: null,
          },
        ]
  );
  return [...stored, ...unset]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map(({ imageUpdatedAt, ...row }) => ({
      ...row,
      lastModified: imageUpdatedAt?.getTime() ?? null,
    }));
}

/** When the company's banner artwork last changed, or null when it has none. */
export async function labelBannerImageVersion(companyId: number, slug: string): Promise<Date | null> {
  const [row] = await db
    .select({ imageUpdatedAt: colors.imageUpdatedAt })
    .from(colors)
    .where(and(companyColor(companyId, slug), isNotNull(colors.imageData)));
  return row?.imageUpdatedAt ?? null;
}

export async function readLabelBannerImage(companyId: number, slug: string) {
  const [row] = await db
    .select({ imageData: colors.imageData, imageUpdatedAt: colors.imageUpdatedAt })
    .from(colors)
    .where(companyColor(companyId, slug));
  return row;
}
