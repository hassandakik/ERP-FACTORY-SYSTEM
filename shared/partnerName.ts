import type { ApplicationLanguage } from "./applicationLanguageContract";

export interface PartnerNamed {
  partnerName?: string | null;
  partnerNameAr?: string | null;
}

/**
 * The name a company gave its partner, as the {partner} parameter of the price
 * and profit labels. A company without one gets the ordinary word. The French
 * labels read "Prix {partner}", so the French value carries its preposition.
 */
export function partnerNameIn(company: PartnerNamed | null | undefined, language: ApplicationLanguage): string {
  const name = company?.partnerName?.trim();
  if (language === "ar") return company?.partnerNameAr?.trim() || name || "الشريك";
  if (language === "fr") return name ? frenchOf(name) : "du partenaire";
  return name || "Partner";
}

function frenchOf(name: string): string {
  return /^[aeiouyàâäéèêëîïôöùûü]/i.test(name) ? `d’${name}` : `de ${name}`;
}
