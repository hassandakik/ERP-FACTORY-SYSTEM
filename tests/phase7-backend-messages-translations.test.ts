import { describe, expect, it } from "vitest";
import { translateApprovedInterfaceText } from "../client/src/components/ApplicationInterfaceTranslatorHelpers";
import {
  backendMessagesPhase7Translations,
  isPhase7BackendMessageText,
  translatePhase7BackendMessageText,
} from "../client/src/i18n/backendMessagesPhase7Translations";

describe("Phase 7 backend-message translations", () => {
  it("covers every reviewed backend phrase exactly once", () => {
    // 658 reviewed entries, plus the 20 Phase 3 accounting/payroll/loading/inventory
    // compatibility entries added during the accounting closeout, plus the 12 carried
    // in by the Phase 3 latest-main sync (b86cb44), plus 6 more reviewed entries
    // added since, plus the 3 remote-support watch phrases reviewed in Phase 33E
    // (27bd1a8), plus the pool-timeout and CSRF rejection phrases the Phase 9
    // release ratchet required (702), plus the 25 Priority Scan configuration,
    // queue and routing messages (#2032), plus the fixed-palette color and
    // legacy move guards that replaced the free-text color length message
    // (#2141), plus the 15 fail-closed post-offload, duty and reversal guards
    // (#2241) and the 2 dedicated freight-payee guards (#2245), plus the 5
    // intercompany parent-journal guards for purchase-order edits (#2261) (750),
    // plus 8 reviewed entries (with Arabic/French) merged on main by
    // 2026-10-30 (758), plus the 5 entries merged on main by 2026-11-03 (763),
    // plus the 25 reviewed Factory mix cost-integrity refusals (source-edit
    // review, lifecycle, finalize/delete/restore and replay guards) (788),
    // plus the 4 refusals of the manifest access boundary (operational role,
    // export center, unknown API route, account migration), for a total of 792.
    // Notification Phases 1–4 and the latest-main catalog bring the total to 836;
    // 5 preference and history validation phrases from Phases 5–6 bring it to 841.
    // The 9 chat, route and journal messages surfaced by the architecture
    // refactor bring the combined catalog to 850; the 11 Individual access
    // refusals and results bring it to 861. Refusing legacy .xls uploads (audit
    // 2.20) reworded the Excel-only message and added the .xls refusal: 862.
    // Refusing active-content uploads (HTML, SVG, XML, scripts) adds 1: 863.
    // The 12 automatic monthly payroll guards, account refusals and narration: 875.
    // The connector adds 247 backend messages covering validation, permissions and posting.
    // Another 53 cover isolated workflows, payment checks and report approvals.
    // Two-step sign-in and passkey hardening (3.37.0) add 10 sign-in messages: 1185.
    // Account security alerts (3.38.0) add 17 alert titles and messages and 3 settings texts ("Password changed" was already translated): 1205.
    // The code agent's sensitive-file refusal (3.38.7) adds 1: 1206.
    // Two-step sign-in from My Settings and the admin reset (3.43.0) add 8: 1214.
    // The staff chat request to upload a file again before sending it adds 1: 1215.
    // The two refusals when a charged draft transfer changed or has pending revisions: 1217.
    expect(backendMessagesPhase7Translations).toHaveLength(1217);
    expect(isPhase7BackendMessageText("HMD access revoked")).toBe(true);
    expect(new Set(backendMessagesPhase7Translations.map((entry) => entry.en)).size).toBe(1217);

    for (const entry of backendMessagesPhase7Translations) {
      expect(entry.en.trim()).not.toBe("");
      expect(entry.ar.trim()).not.toBe("");
      expect(entry.fr.trim()).not.toBe("");
    }
  });

  it("translates connector posting and report errors in both supported languages", () => {
    expect(translatePhase7BackendMessageText("Foreign voucher amount mismatch", "ar")).toBe(
      "مبلغ سند العملة الأجنبية غير مطابق"
    );
    expect(translatePhase7BackendMessageText("Report source unavailable", "fr")).toBe("Source du rapport indisponible");
  });

  it("translates the Priority Scan fixed-palette guards", () => {
    expect(translatePhase7BackendMessageText("Priority color must be one of the 11 approved HEX colors.", "fr")).toBe(
      "La couleur de priorité doit être l’une des 11 couleurs HEX approuvées."
    );
    expect(
      translatePhase7BackendMessageText(
        "Only an existing active priority can be moved without choosing a new color.",
        "ar"
      )
    ).toBe("لا يمكن نقل سوى أولوية نشطة موجودة دون اختيار لون جديد.");
    expect(isPhase7BackendMessageText("Color is required and must be 64 characters or fewer.")).toBe(false);
  });

  it("translates the active-content upload refusal", () => {
    const refusal = "This file type is not allowed. Upload an image, PDF or office document instead.";
    expect(isPhase7BackendMessageText(refusal)).toBe(true);
    expect(translatePhase7BackendMessageText(refusal, "fr")).toBe(
      "Ce type de fichier n’est pas autorisé. Téléversez plutôt une image, un PDF ou un document bureautique."
    );
    expect(translatePhase7BackendMessageText(refusal, "ar")).toBe(
      "نوع الملف هذا غير مسموح به. ارفع صورة أو ملف PDF أو مستند مكتبي بدلاً من ذلك."
    );
  });

  it("translates the code agent's sensitive-file refusal", () => {
    const message = 'Sensitive file rejected: ".env"';
    expect(translatePhase7BackendMessageText(message, "ar")).toBe('تم رفض الملف الحساس: ".env"');
    expect(translatePhase7BackendMessageText(message, "fr")).toBe('Fichier sensible refusé : ".env"');
  });

  it("translates the PO-import preview rejection", () => {
    expect(translatePhase7BackendMessageText("Container data not found in preview", "ar")).toBe(
      "لم يتم العثور على بيانات الحاوية في المعاينة"
    );
    expect(translatePhase7BackendMessageText("Container data not found in preview", "fr")).toBe(
      "Données du conteneur introuvables dans l\u2019aperçu"
    );
    expect(isPhase7BackendMessageText("Container data not found in preview")).toBe(true);
  });

  it("translates authentication, import, approval and operations messages", () => {
    expect(translatePhase7BackendMessageText("Search Stock Items", "ar")).toBe("البحث في عناصر المخزون");
    expect(translatePhase7BackendMessageText("Too many login attempts. Please try again later.", "fr")).toBe(
      "Trop de tentatives de connexion. Veuillez réessayer plus tard."
    );
    expect(translatePhase7BackendMessageText("No active WhatsApp recipients configured", "ar")).toBe(
      "لا يوجد مستلمون نشطون مهيؤون في واتساب"
    );
    expect(translatePhase7BackendMessageText("Security audit unavailable", "fr")).toBe(
      "Audit de sécurité indisponible"
    );
    expect(
      translatePhase7BackendMessageText("Golden Coast owner-withdrawal clearing account is duplicated", "fr")
    ).toBe("Le compte de compensation des retraits du propriétaire de Golden Coast est dupliqué");
    expect(
      translatePhase7BackendMessageText(
        "GC-OWNER-WITHDRAWAL is already used by another ledger role; repair the chart of accounts first",
        "ar"
      )
    ).toBe("GC-OWNER-WITHDRAWAL مستخدم بالفعل لدور آخر في دفتر الأستاذ؛ أصلح دليل الحسابات أولاً");
  });

  it("translates factory production bonus labels and templates", () => {
    expect(translatePhase7BackendMessageText("Production Bonus", "ar")).toBe("مكافأة الإنتاج");
    expect(translatePhase7BackendMessageText("Other Bonus", "fr")).toBe("Autre prime");
    expect(translatePhase7BackendMessageText("Copied settings from 2026-08-06", "fr")).toBe(
      "Paramètres copiés depuis le 2026-08-06"
    );
    expect(
      translatePhase7BackendMessageText(
        "Nadia belongs to multiple production positions on 2026-08-07. Select a Production Position before saving Stock Entry.",
        "ar"
      )
    ).toBe("العامل Nadia ينتمي إلى عدة مناصب إنتاج بتاريخ 2026-08-07. اختر منصب الإنتاج قبل حفظ إدخال المخزون.");
  });

  it("translates factory FX validation messages", () => {
    expect(translatePhase7BackendMessageText("Factory fxRateToUsd for AUD is required.", "fr")).toBe(
      "Le taux Factory fxRateToUsd pour AUD est requis."
    );
    expect(translatePhase7BackendMessageText("Factory fxRateToUsd for AUD must be numeric.", "ar")).toBe(
      "يجب أن يكون معدل Factory fxRateToUsd للعملة AUD رقميًا."
    );
    expect(translatePhase7BackendMessageText("Factory fxRateToUsd for AUD must be a positive finite rate.", "ar")).toBe(
      "يجب أن يكون معدل Factory fxRateToUsd للعملة AUD موجبًا ومحدودًا."
    );
    expect(isPhase7BackendMessageText("Factory fxRateToUsd for AUD must be numeric.")).toBe(true);
  });

  it("translates Phase 3 accounting, payroll, loading and inventory messages", () => {
    expect(translatePhase7BackendMessageText("Proforma capacity returned for the wrong loading order", "fr")).toBe(
      "La capacité de la proforma a été renvoyée pour le mauvais ordre de chargement"
    );
    expect(translatePhase7BackendMessageText("Only months with movement are shown", "ar")).toBe(
      "يتم عرض الأشهر التي تحتوي على حركة فقط"
    );
    expect(translatePhase7BackendMessageText("Unable to create Inventory control account for company 7", "fr")).toBe(
      "Impossible de créer le compte de contrôle des stocks pour la société 7"
    );
    expect(
      translatePhase7BackendMessageText("Phase 3 could not create ledger Payroll Expense for company 7", "ar")
    ).toBe("تعذر على المرحلة 3 إنشاء دفتر الأستاذ Payroll Expense للشركة 7");
    expect(translatePhase7BackendMessageText("cashAccountId is required for non-zero payroll payment", "fr")).toBe(
      "cashAccountId est requis pour un paiement de paie non nul"
    );
  });

  it("preserves business values while translating nested operational fragments", () => {
    expect(translatePhase7BackendMessageText("Import job JOB-42 not found", "ar")).toBe(
      "لم يتم العثور على مهمة الاستيراد JOB-42"
    );
    expect(translatePhase7BackendMessageText("Quantity 12 for stock item 44 exceeds available stock (8)", "fr")).toBe(
      "La quantité 12 de l’article de stock 44 dépasse le stock disponible (8)"
    );
    expect(translatePhase7BackendMessageText('Voucher JV-88: "Office rent" — 1,500 from Main Bank', "ar")).toBe(
      "السند JV-88: «Office rent» — 1,500 من Main Bank"
    );
    expect(
      translatePhase7BackendMessageText("Daily ZIP sent to WhatsApp — 3 companies (start → today) (1 skipped).", "fr")
    ).toBe("ZIP quotidien envoyé sur WhatsApp — 3 entreprise(s) (début → aujourd’hui) (1 ignorée(s)).");
    expect(translatePhase7BackendMessageText("Daily ZIP sent to WhatsApp — 3 companies (full history).", "ar")).toBe(
      "تم إرسال ملف ZIP اليومي إلى واتساب — 3 شركة (السجل الكامل)."
    );
  });

  it("switches directly between Arabic and French", () => {
    expect(translatePhase7BackendMessageText("تم رفض الوصول", "fr")).toBe("Accès refusé");
    expect(translatePhase7BackendMessageText("Compte introuvable", "ar")).toBe("لم يتم العثور على الحساب");
  });

  it("translates the route-sweep validation messages", () => {
    expect(translatePhase7BackendMessageText("enabled must be a boolean", "ar")).toBe(
      "يجب أن تكون enabled قيمة منطقية (true أو false)"
    );
    expect(translatePhase7BackendMessageText("date is required and must be a valid date", "fr")).toBe(
      "La date est requise et doit être une date valide"
    );
    expect(translatePhase7BackendMessageText("Metric not found", "ar")).toBe("لم يتم العثور على المقياس");
    expect(translatePhase7BackendMessageText("Invalid archive ID", "fr")).toBe("Identifiant d’archive non valide");
    expect(translatePhase7BackendMessageText("voucherType is required", "ar")).toBe("الحقل voucherType مطلوب");
    expect(translatePhase7BackendMessageText("totalAmount is required", "fr")).toBe("Le champ totalAmount est requis");
    expect(isPhase7BackendMessageText("each entry requires an integer metricId")).toBe(true);
  });

  it("recognizes reviewed messages without translating stored business values", () => {
    expect(isPhase7BackendMessageText("Request must be approved before it can be executed")).toBe(true);
    expect(isPhase7BackendMessageText("Production Bonus")).toBe(true);
    expect(isPhase7BackendMessageText("HMD INTERNATIONAL GROUP")).toBe(false);
    expect(translatePhase7BackendMessageText("HMD INTERNATIONAL GROUP", "ar")).toBeNull();
    expect(translatePhase7BackendMessageText("MSKU1786517", "fr")).toBeNull();
    expect(translatePhase7BackendMessageText("JV-2026-0042", "ar")).toBeNull();
  });

  it.each([
    ["This location is not assigned to you", "هذا الموقع غير مخصص لك", "Cet emplacement ne vous est pas attribué"],
    [
      "Invalid cash ledger account",
      "حساب النقدية في دفتر الأستاذ غير صالح",
      "Compte de trésorerie du grand livre invalide",
    ],
    ["Invalid company selected", "الشركة المحددة غير صالحة", "La société sélectionnée est invalide"],
    [
      "No access to the requested company",
      "ليس لديك صلاحية الوصول إلى الشركة المطلوبة",
      "Vous n’avez pas accès à la société demandée",
    ],
  ])("translates extracted route messages without changing their English response: %s", (english, arabic, french) => {
    expect(translatePhase7BackendMessageText(english, "en")).toBe(english);
    expect(translatePhase7BackendMessageText(english, "ar")).toBe(arabic);
    expect(translatePhase7BackendMessageText(english, "fr")).toBe(french);
  });

  it("keeps container and purchase-order identifiers intact in the displayed journal description", () => {
    const description = "MSCU-42 - PO PO-2026-118";
    expect(translatePhase7BackendMessageText(description, "en")).toBe(description);
    expect(translatePhase7BackendMessageText(description, "ar")).toBe("MSCU-42 - أمر شراء PO-2026-118");
    expect(translatePhase7BackendMessageText(description, "fr")).toBe("MSCU-42 - BC PO-2026-118");
  });

  it.each([
    ["start - PO today", "start - أمر شراء today", "start - BC today"],
    ["today - PO start", "today - أمر شراء start", "today - BC start"],
    ["MSCU-42 - PO start", "MSCU-42 - أمر شراء start", "MSCU-42 - BC start"],
  ])("preserves catalog words used as container and PO identifiers: %s", (english, arabic, french) => {
    expect(translateApprovedInterfaceText(english, "ar")).toBe(arabic);
    expect(translateApprovedInterfaceText(english, "fr")).toBe(french);
    expect(translateApprovedInterfaceText(arabic, "fr")).toBe(french);
    expect(translateApprovedInterfaceText(french, "en")).toBe(english);
  });

  it.each([
    [
      "Voucher created: JV of $1234.5 on 2026-11-24",
      "تم إنشاء السند: JV بقيمة $1234.5 بتاريخ 2026-11-24",
      "Pièce créée : JV de $1234.5 le 2026-11-24",
    ],
    ["Voucher creation failed: TEST-42", "فشل إنشاء السند: TEST-42", "Échec de la création de la pièce : TEST-42"],
    ["Stock transfer failed: TEST-42", "فشل تحويل المخزون: TEST-42", "Échec du transfert de stock : TEST-42"],
    [
      "This draft is incomplete (missing a resolved source/destination location or item quantities), so I didn't submit it. Please provide the exact source location, destination location, and item(s)/quantities.",
      "هذه المسودة غير مكتملة (لم يُحدَّد موقع المصدر أو الوجهة أو كميات الأصناف)، لذلك لم أرسلها. يرجى تحديد موقع المصدر وموقع الوجهة والأصناف وكمياتها بدقة.",
      "Ce brouillon est incomplet (emplacement source ou destination non résolu, ou quantités manquantes), je ne l’ai donc pas envoyé. Veuillez préciser les emplacements source et destination ainsi que les articles et leurs quantités.",
    ],
  ])("translates complete chat confirmations before generic voucher labels: %s", (english, arabic, french) => {
    expect(translateApprovedInterfaceText(english, "en")).toBe(english);
    expect(translateApprovedInterfaceText(english, "ar")).toBe(arabic);
    expect(translateApprovedInterfaceText(english, "fr")).toBe(french);
  });
});
