import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

/** The phone/tablet sale-notes field (moved out of PosMobileLayout to keep that file under its size cap). */
export function PosMobileNotes({ notes, setNotes }: { notes: string; setNotes: (v: string) => void }) {
  const { t } = useModuleTranslation(posCatalog);

  return (
    <section className="px-3 pb-4 sm:px-4" aria-label={t("pos.posMobileNotes.saleNotes")}>
      <Label htmlFor="input-mobile-notes" className="mb-1.5 block text-xs text-muted-foreground">
        {t("pos.posMobileNotes.notes")}
      </Label>
      <Textarea
        id="input-mobile-notes"
        placeholder={t("pos.posMobileNotes.optionalNotes")}
        value={notes}
        onChange={(event) => setNotes(event.target.value)}
        className="min-h-24 resize-y text-base"
        data-testid="input-mobile-notes"
      />
    </section>
  );
}
