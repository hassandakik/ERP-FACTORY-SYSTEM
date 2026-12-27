import {
  getCompany,
  type MigrationCompanyRow,
} from "../../../services/sp/migration-rehearsal/spMigrationRehearsalCommonHelpers";

export async function validateMigrationPair(
  req: import("express").Request,
  res: import("express").Response,
  requireConfirmation = true
): Promise<{
  sourceId: number;
  targetId: number;
  sourceCompany: MigrationCompanyRow;
  targetCompany: MigrationCompanyRow;
} | null> {
  const resolveBodySourceCompanyId = () => String(req.body?.sourceCompanyId ?? req.query?.sourceCompanyId ?? "");
  const sourceId = Number.parseInt(resolveBodySourceCompanyId(), 10);
  const targetId = Number.parseInt(String(req.body?.targetCompanyId ?? req.query?.targetCompanyId ?? ""), 10);
  if (!sourceId || !targetId) {
    res.status(400).json({ message: "sourceCompanyId and targetCompanyId are required" });
    return null;
  }
  if (sourceId === targetId) {
    res.status(400).json({ message: "Source and target companies must be different" });
    return null;
  }

  const sourceCompany = await getCompany(sourceId);
  const targetCompany = await getCompany(targetId);
  if (!sourceCompany) {
    res.status(404).json({ message: "Source company not found" });
    return null;
  }
  if (!targetCompany) {
    res.status(404).json({ message: "Target company not found" });
    return null;
  }
  if (sourceCompany.company_type !== "erp") {
    res.status(400).json({ message: "Source company must be type 'erp'" });
    return null;
  }
  if (targetCompany.company_type !== "supplier_partner") {
    res.status(400).json({ message: "Target company must be type 'supplier_partner'" });
    return null;
  }

  if (requireConfirmation) {
    if (req.body?.confirmation !== "MIGRATE") {
      res.status(400).json({ message: 'Requires confirmation = "MIGRATE"' });
      return null;
    }
    if (!req.body?.companyNameConfirm || req.body.companyNameConfirm.trim() !== sourceCompany.name) {
      res.status(400).json({ message: `Company name confirmation must match exactly: "${sourceCompany.name}"` });
      return null;
    }
  }

  return { sourceId, targetId, sourceCompany, targetCompany };
}
