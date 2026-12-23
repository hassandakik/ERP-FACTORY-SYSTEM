import { useState } from "react";
import { Copy, Pencil, RotateCcw, Save, Trash2 } from "lucide-react";
import type { SavedScenario, ScenarioFeature } from "@shared/factoryIntelligence/requests";
import { confirmAction } from "@/components/ConfirmHost";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { OptionPicker } from "./OptionPicker";
import { useScenarios } from "./useScenarios";

type NameRequest = { mode: "new" | "rename" | "copy"; name: string };

function NameDialog({
  request,
  onClose,
  onSubmit,
}: {
  request: NameRequest | null;
  onClose: () => void;
  onSubmit: (name: string) => Promise<boolean>;
}) {
  const { t } = useModuleTranslation(factoryCatalog);
  const [name, setName] = useState(request?.name ?? "");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    if (await onSubmit(name.trim())) onClose();
    setBusy(false);
  };
  return (
    <Dialog open={request !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {request?.mode === "rename"
              ? t("factory.ownerIntelligence.renameScenario")
              : t("factory.ownerIntelligence.saveScenario")}
          </DialogTitle>
        </DialogHeader>
        <DialogBody>
          <Label className="space-y-1">
            <span>{t("factory.ownerIntelligence.name")}</span>
            <Input
              value={name}
              maxLength={120}
              autoFocus
              onChange={(event) => setName(event.target.value)}
              data-testid="input-scenario-name"
            />
          </Label>
        </DialogBody>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {t("factory.ownerIntelligence.cancel")}
          </Button>
          <Button
            type="button"
            disabled={busy || name.trim() === ""}
            onClick={() => void submit()}
            data-testid="button-scenario-save-name"
          >
            {t("factory.ownerIntelligence.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type Props<Payload> = {
  feature: ScenarioFeature;
  current: Payload;
  onLoad: (payload: Payload) => void;
  onReset: () => void;
  /** Scenarios shown next to the current inputs. */
  compared?: number[];
  onCompare?: (ids: number[], scenarios: SavedScenario<Payload>[]) => void;
};

export function ScenarioBar<Payload>({ feature, current, onLoad, onReset, compared, onCompare }: Props<Payload>) {
  const { t } = useModuleTranslation(factoryCatalog);
  const store = useScenarios<Payload>(feature);
  const [openId, setOpenId] = useState<number | null>(null);
  const [naming, setNaming] = useState<NameRequest | null>(null);
  const open = store.scenarios.find((scenario) => scenario.id === openId);
  const options = store.scenarios.map((scenario) => ({ value: String(scenario.id), label: scenario.name }));

  const submitName = async (name: string) => {
    if (naming?.mode === "rename" && open) return (await store.update(open.id, { name })) !== null;
    const saved = await store.create(name, naming?.mode === "copy" && open ? open.payload : current);
    if (saved) setOpenId(saved.id);
    return saved !== null;
  };
  const remove = async () => {
    if (!open) return;
    const sure = await confirmAction({
      title: t("factory.ownerIntelligence.deleteThisScenario"),
      details: [{ label: t("factory.ownerIntelligence.name"), value: open.name }],
      confirmText: t("factory.ownerIntelligence.delete"),
      tone: "destructive",
    });
    if (sure && (await store.remove(open.id))) setOpenId(null);
  };
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="scenario-bar">
      <OptionPicker
        label={t("factory.ownerIntelligence.openAScenario")}
        placeholder={t("factory.ownerIntelligence.savedScenariosCount", { count: options.length })}
        options={options}
        selected={openId === null ? [] : [String(openId)]}
        onChange={([id]) => {
          const scenario = store.scenarios.find((entry) => String(entry.id) === id);
          if (!scenario) return;
          setOpenId(scenario.id);
          onLoad(scenario.payload);
        }}
        className="h-9 w-56"
        data-testid="picker-scenario"
      />
      {onCompare && (
        <OptionPicker
          multiple
          label={t("factory.ownerIntelligence.compareScenarios")}
          placeholder={t("factory.ownerIntelligence.compareScenarios")}
          options={options}
          selected={(compared ?? []).map(String)}
          onChange={(ids) =>
            onCompare(
              ids.map(Number),
              store.scenarios.filter((entry) => ids.includes(String(entry.id)))
            )
          }
          className="h-9 w-56"
          data-testid="picker-compare"
        />
      )}
      {open && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => void store.update(open.id, { payload: current })}
        >
          <Save className="h-4 w-4" aria-hidden="true" />
          {t("factory.ownerIntelligence.saveChanges")}
        </Button>
      )}
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => setNaming({ mode: "new", name: "" })}
        data-testid="button-save-scenario"
      >
        <Save className="h-4 w-4" aria-hidden="true" />
        {t("factory.ownerIntelligence.saveAsNew")}
      </Button>
      {open && (
        <>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setNaming({ mode: "rename", name: open.name })}
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
            {t("factory.ownerIntelligence.rename")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() =>
              setNaming({ mode: "copy", name: t("factory.ownerIntelligence.nameCopy", { name: open.name }) })
            }
          >
            <Copy className="h-4 w-4" aria-hidden="true" />
            {t("factory.ownerIntelligence.duplicate")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => void remove()}
            data-testid="button-delete-scenario"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            {t("factory.ownerIntelligence.delete")}
          </Button>
        </>
      )}
      <Button
        type="button"
        size="sm"
        variant="ghost"
        onClick={() => {
          setOpenId(null);
          onReset();
        }}
      >
        <RotateCcw className="h-4 w-4" aria-hidden="true" />
        {t("factory.ownerIntelligence.reset")}
      </Button>
      {naming && (
        <NameDialog
          key={`${naming.mode}:${openId}`}
          request={naming}
          onClose={() => setNaming(null)}
          onSubmit={submitName}
        />
      )}
    </div>
  );
}
