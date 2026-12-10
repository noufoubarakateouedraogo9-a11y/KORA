// Pays de résidence exclusivement verrouillé sur le Burkina Faso (BF).
export const LOCKED_COUNTRY_CODE = "BF" as const;

export const COUNTRIES = [{ code: "BF" }] as const;

export function countryName(code: string, _locale = "fr") {
  if (code === "BF") return "Burkina Faso";
  return "Burkina Faso";
}

export function currencyForCountry(_code: string) {
  return "XOF";
}

/**
 * EXACTEMENT ces 7 langues requises :
 * 1. Français (fr)
 * 2. Anglais (en)
 * 3. Espagnol (es)
 * 4. Allemand (de)
 * 5. Arabe (ar - RTL)
 * 6. Chinois (zh)
 * 7. Japonais (ja)
 */
export const ALLOWED_LANGUAGES = [
  { code: "fr", name: "Français", nativeName: "Français", flag: "🇫🇷", dir: "ltr" },
  { code: "en", name: "Anglais", nativeName: "English", flag: "🇬🇧", dir: "ltr" },
  { code: "es", name: "Espagnol", nativeName: "Español", flag: "🇪🇸", dir: "ltr" },
  { code: "de", name: "Allemand", nativeName: "Deutsch", flag: "🇩🇪", dir: "ltr" },
  { code: "ar", name: "Arabe", nativeName: "العربية", flag: "🇸🇦", dir: "rtl" },
  { code: "zh", name: "Chinois", nativeName: "中文", flag: "🇨🇳", dir: "ltr" },
  { code: "ja", name: "Japonais", nativeName: "日本語", flag: "🇯🇵", dir: "ltr" },
] as const;

export type SupportedLocale = typeof ALLOWED_LANGUAGES[number]["code"];
