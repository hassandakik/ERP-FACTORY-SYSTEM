import { ErrorState } from "@/components/ui/page-state";
import { activationProps } from "@/lib/keyboardActivation";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/PageHeader";
import { Loader2, Plus } from "lucide-react";
import { LabelBannerColorCard } from "./LabelBannerColorCard";
import { LabelBannersSettingsCardAddColorForm, useLabelBannersSettingsState } from "./useLabelBannersSettingsState";
import { LabelBannersSettingsCard } from "./LabelBannersSettingsCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

export default function LabelBannersSettings() {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const state = useLabelBannersSettingsState();
  const {
    addColorHex,
    addFile,
    addFileInputRef,
    addLabel,
    addOpen,
    addingColor,
    colors,
    handleAddSubmit,
    isLoading,
    loadFailed,
    refetch,
    setAddColorHex,
    setAddFile,
    setAddLabel,
    setAddOpen,
    slugPreview,
  } = state;

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-4xl mx-auto">
      <PageHeader
        title={t("factory-stock.labelBannerImages")}
        subtitle={t("factory-stock.manageLabelColorsAnd")}
        showBackButton
      />

      {isLoading && (
        <div className="flex items-center gap-2 text-muted-foreground text-sm py-8 justify-center">
          <Loader2 className="h-4 w-4 animate-spin" />
          {t("factory-stock.loading2")}
        </div>
      )}

      {loadFailed && <ErrorState onAction={() => void refetch()} actionLabel={t("factory-stock.tryAgain2")} />}

      {!isLoading && !loadFailed && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {colors.map((c) => (
            <LabelBannerColorCard key={c.slug} c={c} state={state} />
          ))}

          {/* Add New Color card */}
          {!addOpen ? (
            <AddColorCard setAddOpen={setAddOpen} />
          ) : (
            <LabelBannersSettingsCardAddColorForm
              addColorHex={addColorHex}
              addFile={addFile}
              addFileInputRef={addFileInputRef}
              addLabel={addLabel}
              addingColor={addingColor}
              handleAddSubmit={handleAddSubmit}
              setAddColorHex={setAddColorHex}
              setAddFile={setAddFile}
              setAddLabel={setAddLabel}
              setAddOpen={setAddOpen}
              slugPreview={slugPreview}
            />
          )}
        </div>
      )}

      <LabelBannersSettingsCard />
    </div>
  );
}

function AddColorCard({ setAddOpen }: { setAddOpen: (open: boolean) => void }) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <Card
      className="border-dashed flex items-center justify-center cursor-pointer hover-elevate min-h-[220px]"
      {...activationProps(() => setAddOpen(true))}
      data-testid="card-add-color"
    >
      <div className="flex flex-col items-center gap-2 text-muted-foreground p-6">
        <Plus className="h-8 w-8" />
        <span className="text-sm font-medium">{t("factory-stock.addColor")}</span>
      </div>
    </Card>
  );
}
