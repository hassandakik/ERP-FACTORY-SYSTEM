import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Copy, Pencil, RotateCcw, Save, Trash2 } from "lucide-react";
import type { SavedScenario, ScenarioFeature } from "@shared/factoryIntelligence/requests";
import { confirmAction } from "@/components/ConfirmHost";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";
import { requiredText } from "@/components/form-dialog/formSchemas";
import { Button } from "@/components/ui/button";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { OptionPicker } from "./OptionPicker";
import { useScenarios } from "./useScenarios";

type NameRequest = { mode: "new" | "rename" | "copy"; name: string };

const nameSchema = z.object({ name: requiredText().max(120) });

function NameDialog({
  request,
  onClose,
  onSubmit,
}: {
  request: NameRequest;
  onClose: () => void;
  onSubmit: (name: string) => Promise<boolean>;
}) {
  const { t } = useModuleTranslation(factoryCatalog);
  const form = useForm<z.infer<typeof nameSchema>>({
    resolver: zodResolver(nameSchema),
    defaultValues: { name: request.name },
  });
  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      form={form}
      title={
        request.mode === "rename"
          ? t("factory.ownerIntelligence.renameScenario")
          : t("factory.ownerIntelligence.saveScenario")
      }
      submit={{ label: t("factory.ownerIntelligence.save") }}
      cancel={{ label: t("factory.ownerIntelligence.cancel") }}
      confirmDiscard={false}
      otherErrors="caller"
      onSubmit={async ({ name }) => {
        if (await onSubmit(name)) onClose();
      }}
    >
      <FormTextField
        control={form.control}
        name="name"
        label={t("factory.ownerIntelligence.name")}
        testId="input-scenario-name"
      />
    </FormDialog>
  );
}

function OpenScenarioActions({
  name,
  onSave,
  onName,
  onDelete,
}: {
  name: string;
  onSave: () => void;
  onName: (request: NameRequest) => void;
  onDelete: () => void;
}) {
  const { t } = useModuleTranslation(factoryCatalog);
  const confirmDelete = async () => {
    const sure = await confirmAction({
      title: t("factory.ownerIntelligence.deleteThisScenario"),
      details: [{ label: t("factory.ownerIntelligence.name"), value: name }],
      confirmText: t("factory.ownerIntelligence.delete"),
      tone: "destructive",
    });
    if (sure) onDelete();
  };
  return (
    <>
      <Button type="button" size="sm" variant="outline" onClick={onSave}>
        <Save className="h-4 w-4" aria-hidden="true" />
        {t("factory.ownerIntelligence.saveChanges")}
      </Button>
      <Button type="button" size="sm" variant="ghost" onClick={() => onName({ mode: "rename", name })}>
        <Pencil className="h-4 w-4" aria-hidden="true" />
        {t("factory.ownerIntelligence.rename")}
      </Button>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        onClick={() => onName({ mode: "copy", name: t("factory.ownerIntelligence.nameCopy", { name }) })}
      >
        <Copy className="h-4 w-4" aria-hidden="true" />
        {t("factory.ownerIntelligence.duplicate")}
      </Button>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        onClick={() => void confirmDelete()}
        data-testid="button-delete-scenario"
      >
        <Trash2 className="h-4 w-4" aria-hidden="true" />
        {t("factory.ownerIntelligence.delete")}
      </Button>
    </>
  );
}

const scenarioOptions = (scenarios: readonly { id: number; name: string }[]) =>
  scenarios.map((scenario) => ({ value: String(scenario.id), label: scenario.name }));

function ComparePicker<Payload>({
  scenarios,
  compared,
  onCompare,
}: {
  scenarios: SavedScenario<Payload>[];
  compared?: number[];
  onCompare: (ids: number[], scenarios: SavedScenario<Payload>[]) => void;
}) {
  const { t } = useModuleTranslation(factoryCatalog);
  return (
    <OptionPicker
      multiple
      label={t("factory.ownerIntelligence.compareScenarios")}
      placeholder={t("factory.ownerIntelligence.compareScenarios")}
      options={scenarioOptions(scenarios)}
      selected={(compared ?? []).map(String)}
      onChange={(ids) =>
        onCompare(
          ids.map(Number),
          scenarios.filter((entry) => ids.includes(String(entry.id)))
        )
      }
      className="h-9 w-56"
      data-testid="picker-compare"
    />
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
  const options = scenarioOptions(store.scenarios);

  const submitName = async (name: string) => {
    if (naming?.mode === "rename" && open) return (await store.update(open.id, { name })) !== null;
    const saved = await store.create(name, naming?.mode === "copy" && open ? open.payload : current);
    if (saved) setOpenId(saved.id);
    return saved !== null;
  };
  const remove = async () => {
    if (open && (await store.remove(open.id))) setOpenId(null);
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
      {onCompare && <ComparePicker scenarios={store.scenarios} compared={compared} onCompare={onCompare} />}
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
        <OpenScenarioActions
          name={open.name}
          onSave={() => void store.update(open.id, { payload: current })}
          onName={setNaming}
          onDelete={() => void remove()}
        />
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
