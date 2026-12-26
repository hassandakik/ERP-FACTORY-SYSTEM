import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Keyboard } from "lucide-react";
import { ShortcutsDialogView, type ShortcutDef, type ShortcutGroup } from "./ShortcutsDialogView";
import { useKeyboardShortcutHandler } from "./useKeyboardShortcutHandler";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { panelsCatalog, panelsText } from "@/i18n/catalog/panels";

const isMac = typeof navigator !== "undefined" && /Mac|iPod|iPhone|iPad/.test(navigator.platform);

const MOD_KEY = isMac ? "⌘" : "Ctrl";
const ALT = isMac ? "⌥" : "Alt";

const ERP_NAV_SHORTCUTS: ShortcutDef[] = [
  {
    keys: [ALT, "T"],
    get description() {
      return panelsText("panels.tracking");
    },
  },
  {
    keys: [ALT, "D"],
    get description() {
      return panelsText("panels.dashboard");
    },
  },
  {
    keys: [ALT, "A"],
    get description() {
      return panelsText("panels.accounts");
    },
  },
  {
    keys: [ALT, "V"],
    get description() {
      return panelsText("panels.vouchers");
    },
  },
  {
    keys: [ALT, "I"],
    get description() {
      return panelsText("panels.inventory");
    },
  },
  {
    keys: [ALT, "S"],
    get description() {
      return panelsText("panels.settings");
    },
  },
  {
    keys: [ALT, "P"],
    get description() {
      return panelsText("panels.parties");
    },
  },
  {
    keys: [ALT, "C"],
    get description() {
      return panelsText("panels.containers");
    },
  },
];

const FACTORY_NAV_SHORTCUTS: ShortcutDef[] = [
  {
    keys: [ALT, "O"],
    get description() {
      return panelsText("panels.overview");
    },
  },
  {
    keys: [ALT, "D"],
    get description() {
      return panelsText("panels.daybook");
    },
  },
  {
    keys: [ALT, "A"],
    get description() {
      return panelsText("panels.accounts");
    },
  },
  {
    keys: [ALT, "S"],
    get description() {
      return panelsText("panels.stockAllocation");
    },
  },
  {
    keys: [ALT, "R"],
    get description() {
      return panelsText("panels.rawMaterials");
    },
  },
  {
    keys: [ALT, "B"],
    get description() {
      return panelsText("panels.baleExplorer");
    },
  },
  {
    keys: [ALT, "I"],
    get description() {
      return panelsText("panels.invoicing");
    },
  },
  {
    keys: [ALT, "L"],
    get description() {
      return panelsText("panels.loading2");
    },
  },
  {
    keys: [ALT, "L", "I"],
    get description() {
      return panelsText("panels.locationInventory");
    },
  },
  {
    keys: [ALT, "C"],
    get description() {
      return panelsText("panels.containers");
    },
  },
  {
    keys: [ALT, "P"],
    get description() {
      return panelsText("panels.parties");
    },
  },
  {
    keys: [ALT, "V"],
    get description() {
      return panelsText("panels.vouchers");
    },
  },
];

const GLOBAL_SHORTCUTS: ShortcutGroup[] = [
  {
    get label() {
      return panelsText("panels.modeSwitching");
    },
    shortcuts: [
      {
        keys: [ALT, "1"],
        get description() {
          return panelsText("panels.goToErpBusiness");
        },
      },
      {
        keys: [ALT, "2"],
        get description() {
          return panelsText("panels.goToFactory");
        },
      },
      {
        keys: [ALT, "3"],
        get description() {
          return panelsText("panels.goToProperties");
        },
      },
    ],
  },
  {
    get label() {
      return panelsText("panels.pageActions2");
    },
    shortcuts: [
      {
        keys: ["N"],
        get description() {
          return panelsText("panels.newItemOnSupported");
        },
      },
      {
        keys: ["/"],
        get description() {
          return panelsText("panels.focusSearchBar");
        },
      },
      {
        keys: [MOD_KEY, "K"],
        get description() {
          return panelsText("panels.focusSearchBar");
        },
      },
    ],
  },
  {
    get label() {
      return panelsText("panels.help");
    },
    shortcuts: [
      {
        keys: ["?"],
        get description() {
          return panelsText("panels.showThisShortcutsPanel");
        },
      },
    ],
  },
];

function ShortcutsDialog({ open, onClose, isFactory }: { open: boolean; onClose: () => void; isFactory: boolean }) {
  const { t } = useModuleTranslation(panelsCatalog);
  const modeGroup: ShortcutGroup = isFactory
    ? { label: t("panels.factoryQuickNav"), shortcuts: FACTORY_NAV_SHORTCUTS }
    : { label: t("panels.erpQuickNav"), shortcuts: ERP_NAV_SHORTCUTS };

  const groups = [modeGroup, ...GLOBAL_SHORTCUTS];

  return <ShortcutsDialogView open={open} onClose={onClose} groups={groups} />;
}

export function openKeyboardShortcutsDialog() {
  document.dispatchEvent(new CustomEvent("show-keyboard-shortcuts"));
}

export function KeyboardShortcutsButton() {
  const { t } = useModuleTranslation(panelsCatalog);
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={openKeyboardShortcutsDialog}
      data-testid="button-keyboard-shortcuts"
      title={t("panels.keyboardShortcuts")}
    >
      <Keyboard className="h-4 w-4" />
    </Button>
  );
}

export function KeyboardShortcuts() {
  const keyboardShortcutHandler = useKeyboardShortcutHandler();
  const { open, setOpen, isFactory, clearLChord } = keyboardShortcutHandler;

  useEffect(() => () => clearLChord(), [clearLChord]);

  return <ShortcutsDialog open={open} onClose={() => setOpen(false)} isFactory={isFactory} />;
}
