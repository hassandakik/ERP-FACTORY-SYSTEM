/**
 * Regression: the Create Bale Product dialog (useCreateBaleProductDialogState.ts)
 * posts nameEn/nameAr/descriptionEn/descriptionAr beside name. The Arabic name
 * and description must be stored on the new product.
 */
import { describe, expect, it } from "vitest";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

describe("POST /api/factory/bale-products bilingual create", () => {
  it("persists the Arabic name and description the dialog sends", async () => {
    await withFactoryWorld(async (w) => {
      const name = `${w.tag} Cream Mix`;
      const res = await w.agent.post("/api/factory/bale-products").send({
        name,
        nameEn: name,
        nameAr: "  خليط كريمي  ",
        descriptionEn: "Mixed cream",
        descriptionAr: "وصف عربي",
        grade: "CREAM",
      });
      expect(res.status, res.text).toBe(200);
      expect(res.body).toMatchObject({ name, nameAr: "خليط كريمي", descriptionAr: "وصف عربي" });
      const [row] = await w.q<{
        name: string;
        name_ar: string | null;
        description: string | null;
        description_ar: string | null;
      }>(`SELECT name, name_ar, description, description_ar FROM factory_bale_products WHERE id = $1`, [res.body.id]);
      expect(row).toEqual({ name, name_ar: "خليط كريمي", description: "Mixed cream", description_ar: "وصف عربي" });
    });
  });
});
