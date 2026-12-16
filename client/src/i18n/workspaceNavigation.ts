import { defineModuleCatalog } from "./moduleCatalog";

const english = {
  title: "Discard unsaved changes?",
  message: "Your changes on this page haven’t been saved. You can keep editing or discard them and go back.",
  keep: "Keep editing",
  discard: "Discard changes",
};

const french: typeof english = {
  title: "Abandonner les modifications non enregistrées ?",
  message:
    "Les modifications de cette page ne sont pas enregistrées. Vous pouvez continuer à modifier la page ou abandonner vos modifications et revenir en arrière.",
  keep: "Continuer à modifier",
  discard: "Abandonner les modifications",
};

const arabic: typeof english = {
  title: "هل تريد تجاهل التغييرات غير المحفوظة؟",
  message: "لم تُحفظ التغييرات في هذه الصفحة. يمكنك متابعة التعديل أو تجاهل التغييرات والعودة إلى الصفحة السابقة.",
  keep: "متابعة التعديل",
  discard: "تجاهل التغييرات",
};

export const workspaceNavigation = defineModuleCatalog("workspaceNavigation", english, {
  ar: async () => ({ default: arabic }),
  fr: async () => ({ default: french }),
});
