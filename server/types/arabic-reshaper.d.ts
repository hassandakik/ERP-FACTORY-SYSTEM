// arabic-reshaper ships no types. It is a UMD module whose CommonJS export is
// one object, so ESM code reads it through the default import.
declare module "arabic-reshaper" {
  const arabicReshaper: {
    convertArabic(text: string): string;
    convertArabicBack(text: string): string;
  };
  export default arabicReshaper;
}
