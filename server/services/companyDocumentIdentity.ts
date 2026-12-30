/**
 * Whose name, logo and design a printed or downloaded document carries.
 *
 * Every document made for one company takes these from here, so the heading is
 * the company's own and not a name typed into the report.
 */
import { eq } from "drizzle-orm";
import { companies } from "@shared/schema";
import {
  DEFAULT_EXCEL_APPEARANCE_SETTINGS,
  type ExcelAppearanceSettings,
} from "@shared/universal-excel/appearanceSettings";
import { db } from "../db";
import { logger } from "../lib/logger";
import { loadCompanyExcelAppearance } from "./excelAppearanceSettings";

export interface CompanyDocumentIdentity {
  /** Printed at the top of the document. */
  heading: string;
  appearance: ExcelAppearanceSettings;
}

/** The brand name the company saved, else its own name, else the system name. */
export function documentHeading(
  companyName: string | null | undefined,
  appearance: ExcelAppearanceSettings = DEFAULT_EXCEL_APPEARANCE_SETTINGS
): string {
  const systemName = DEFAULT_EXCEL_APPEARANCE_SETTINGS.brandName;
  if (appearance.brandName !== systemName) return appearance.brandName;
  return companyName?.trim() || systemName;
}

/** For a document that is not made for one company, or when none was given. */
export const DEFAULT_DOCUMENT_IDENTITY: CompanyDocumentIdentity = {
  heading: DEFAULT_EXCEL_APPEARANCE_SETTINGS.brandName,
  appearance: DEFAULT_EXCEL_APPEARANCE_SETTINGS,
};

async function loadCompanyName(companyId: number): Promise<string | undefined> {
  const [company] = await db
    .select({ name: companies.name })
    .from(companies)
    .where(eq(companies.id, companyId))
    .limit(1);
  return company?.name;
}

export async function loadCompanyDocumentIdentity(companyId: number): Promise<CompanyDocumentIdentity> {
  const [appearance, name] = await Promise.all([loadCompanyExcelAppearance(companyId), loadCompanyName(companyId)]);
  return { heading: documentHeading(name, appearance), appearance };
}

/** A document is still sent, in the standard design, when the saved one cannot be read. */
export async function documentIdentityOrDefault(companyId: unknown): Promise<CompanyDocumentIdentity> {
  if (typeof companyId !== "number") return DEFAULT_DOCUMENT_IDENTITY;
  try {
    return await loadCompanyDocumentIdentity(companyId);
  } catch (error) {
    logger.warn("Company design could not be read; the document uses the standard one", { companyId, error });
    return DEFAULT_DOCUMENT_IDENTITY;
  }
}
