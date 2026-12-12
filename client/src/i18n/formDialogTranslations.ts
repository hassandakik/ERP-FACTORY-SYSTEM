import type { ApplicationLanguage } from "@shared/applicationLanguageContract";

/** FormDialog and its field schemas (components/form-dialog): validation messages and the discard prompt. */
export const formDialogTranslations: Array<Record<ApplicationLanguage, string>> = [
  { en: "This field is required.", ar: "هذا الحقل مطلوب.", fr: "Ce champ est obligatoire." },
  { en: "Enter a number.", ar: "أدخل رقمًا.", fr: "Saisissez un nombre." },
  { en: "Enter a whole number.", ar: "أدخل رقمًا صحيحًا.", fr: "Saisissez un nombre entier." },
  {
    en: "Enter a number greater than zero.",
    ar: "أدخل رقمًا أكبر من الصفر.",
    fr: "Saisissez un nombre supérieur à zéro.",
  },
  {
    en: "Enter zero or a positive number.",
    ar: "أدخل صفرًا أو رقمًا موجبًا.",
    fr: "Saisissez zéro ou un nombre positif.",
  },
  { en: "Select an option.", ar: "اختر خيارًا.", fr: "Sélectionnez une option." },
  { en: "Enter a different value.", ar: "أدخل قيمة مختلفة.", fr: "Saisissez une valeur différente." },
  { en: "Check the highlighted fields.", ar: "راجع الحقول المحددة.", fr: "Vérifiez les champs signalés." },
  {
    en: "Discard unsaved changes?",
    ar: "تجاهل التغييرات غير المحفوظة؟",
    fr: "Abandonner les modifications non enregistrées ?",
  },
  {
    en: "The changes you made in this form will be lost.",
    ar: "ستفقد التغييرات التي أجريتها في هذا النموذج.",
    fr: "Les modifications apportées à ce formulaire seront perdues.",
  },
  { en: "Discard", ar: "تجاهل", fr: "Abandonner" },
  { en: "Keep editing", ar: "متابعة التعديل", fr: "Continuer la modification" },
  { en: "Could not save.", ar: "تعذر الحفظ.", fr: "Enregistrement impossible." },
  // Messages from dialogs migrated onto FormDialog.
  {
    en: "Give a reason of at least 5 characters.",
    ar: "اكتب سببًا من 5 أحرف على الأقل.",
    fr: "Indiquez un motif d'au moins 5 caractères.",
  },
  {
    en: "Enter a price with at most 6 decimals.",
    ar: "أدخل سعرًا بستة أرقام عشرية على الأكثر.",
    fr: "Saisissez un prix avec 6 décimales au maximum.",
  },
  {
    en: "Confirm the physical REF first.",
    ar: "أكّد المرجع الفعلي أولًا.",
    fr: "Confirmez d'abord la REF physique.",
  },
  {
    en: "Deduction amount is required",
    ar: "مبلغ الخصم مطلوب",
    fr: "Le montant de la déduction est obligatoire",
  },
  {
    en: "Deduction amount must be positive",
    ar: "يجب أن يكون مبلغ الخصم موجبًا",
    fr: "Le montant de la déduction doit être positif",
  },
];
