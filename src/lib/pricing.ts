import { currencyForCountry } from "./countries";

export type Pricing = {
  amount: number;
  currency: string;
  formatted: string;
  provider: "mobile-money" | "stripe";
  label: string;
};

// Tarifs officiels Kora :
// - Femmes : 1 150 FCFA / mois
// - Hommes : 2 150 FCFA / mois
const XOF_PER_UNIT: Record<string, number> = {
  XOF: 1,
  XAF: 1,
  EUR: 655.957,
  USD: 604.5,
  GBP: 775,
  CAD: 440,
  CHF: 675,
  NGN: 0.46,
};

export function convertToXof(amount: number, currency: string) {
  return amount * (XOF_PER_UNIT[currency] ?? 1);
}

export function getPricing(
  gender: "male" | "female",
  countryCode: string,
): Pricing {
  const currency = currencyForCountry(countryCode);
  const baseXOF = gender === "male" ? 2150 : 1150;
  const rate = 1 / (XOF_PER_UNIT[currency] ?? 1);
  const amount = Math.max(1, Math.round(baseXOF * rate * 100) / 100);

  const formatted = new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency,
    maximumFractionDigits: currency === "XOF" || currency === "XAF" ? 0 : 2,
  }).format(amount);

  const provider = ["XOF", "XAF"].includes(currency) ? "mobile-money" : "stripe";

  return {
    amount,
    currency,
    formatted,
    provider,
    label:
      provider === "mobile-money"
        ? "Wave · Orange Money"
        : `Carte bancaire · ${currency}`,
  };
}

export function getBirthDateRangeForAge(age: number) {
  const now = new Date();
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const max = new Date(today);
  max.setUTCFullYear(max.getUTCFullYear() - age);
  const min = new Date(max);
  min.setUTCFullYear(min.getUTCFullYear() - 1);
  min.setUTCDate(min.getUTCDate() + 1);
  return {
    min: min.toISOString().slice(0, 10),
    max: max.toISOString().slice(0, 10),
  };
}

export function calculateAge(birthDate: string) {
  const [year, month, day] = birthDate.split("-").map(Number);
  if (!year || !month || !day) return Number.NaN;
  const birth = new Date(Date.UTC(year, month - 1, day));
  if (birth.toISOString().slice(0, 10) !== birthDate) return Number.NaN;
  const today = new Date();
  let age = today.getUTCFullYear() - year;
  const beforeBirthday =
    today.getUTCMonth() + 1 < month ||
    (today.getUTCMonth() + 1 === month && today.getUTCDate() < day);
  if (beforeBirthday) age -= 1;
  return age;
}

export function isAdult(birthDate: string) {
  return calculateAge(birthDate) >= 18;
}
