export type Theme =
  | 'classic'
  | 'newyear'
  | 'valentine'
  | 'easter'
  | 'mothersday'
  | 'fathersday'
  | 'summer'
  | 'halloween'
  | 'christmas'
  | 'birthday';
export type ThemeSetting = Theme | 'auto';

export const THEMES: Theme[] = [
  'classic',
  'newyear',
  'valentine',
  'easter',
  'mothersday',
  'fathersday',
  'summer',
  'halloween',
  'christmas',
  'birthday',
];

export const THEME_LABELS: Record<ThemeSetting, string> = {
  auto: '📅 Automatique, selon la date',
  classic: '🎁 Classique',
  newyear: '✨ Nouvel An',
  valentine: '💕 Saint-Valentin',
  easter: '🐣 Pâques',
  mothersday: '🌷 Fête des mères',
  fathersday: '🏆 Fête des pères',
  summer: '☀️ Été',
  halloween: '🎃 Halloween',
  christmas: '🎄 Noël',
  birthday: '🎈 Anniversaire',
};

// En mode auto, le thème dépend de la date (calendrier français) :
// - 1er → 6 janvier            : Nouvel An / Épiphanie
// - 1er → 14 février           : Saint-Valentin
// - Pâques - 14 j → lundi de Pâques : Pâques
// - 10 j avant → fête des mères (dernier dimanche de mai, 1er dimanche de juin si Pentecôte)
// - 10 j avant → fête des pères (3e dimanche de juin)
// - juillet → août             : Été
// - octobre                    : Halloween
// - 15 novembre → 31 décembre  : Noël
// - le reste de l'année        : classique
// Le thème Anniversaire n'est jamais choisi par la date seule : il s'applique sur la liste
// d'un profil dont l'anniversaire tombe dans les 7 jours (voir isBirthdaySoon).
export function resolveTheme(setting: ThemeSetting, date = new Date()): Theme {
  if (setting !== 'auto') return setting;

  const today = startOfDay(date);
  const year = today.getFullYear();
  const month = today.getMonth(); // 0 = janvier
  const day = today.getDate();

  if (month === 0 && day <= 6) return 'newyear';
  if (month === 1 && day <= 14) return 'valentine';

  const easter = easterSunday(year);
  if (isBetween(today, addDays(easter, -14), addDays(easter, 1))) return 'easter';

  const mothersDay = mothersDayFr(year);
  if (isBetween(today, addDays(mothersDay, -10), mothersDay)) return 'mothersday';

  const fathersDay = fathersDayFr(year);
  if (isBetween(today, addDays(fathersDay, -10), fathersDay)) return 'fathersday';

  if (month === 6 || month === 7) return 'summer';
  if (month === 9) return 'halloween';
  if (month === 11 || (month === 10 && day >= 15)) return 'christmas';

  return 'classic';
}

// Anniversaire dans les `daysBefore` prochains jours (aujourd'hui inclus) ou il y a moins de `daysAfter` jours
export function isBirthdaySoon(
  birthday: string | null | undefined,
  date = new Date(),
  daysBefore = 7,
  daysAfter = 1,
): boolean {
  if (!birthday) return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(birthday);
  if (!match) return false;
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);

  const today = startOfDay(date);
  // On regarde l'anniversaire de l'année d'avant, de cette année et de la suivante (passage du 31/12)
  return [-1, 0, 1].some((offset) => {
    const anniversary = birthdayInYear(today.getFullYear() + offset, month, day);
    return isBetween(today, addDays(anniversary, -daysBefore), addDays(anniversary, daysAfter));
  });
}

// --- Dates des fêtes ---

// Dimanche de Pâques (algorithme de Meeus / Jones / Butcher, calendrier grégorien)
export function easterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31) - 1;
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month, day);
}

// Fête des mères en France : dernier dimanche de mai,
// décalée au premier dimanche de juin si elle tombe le jour de la Pentecôte
export function mothersDayFr(year: number): Date {
  const lastSundayOfMay = lastWeekdayOfMonth(year, 4, 0);
  const pentecost = addDays(easterSunday(year), 49);
  if (sameDay(lastSundayOfMay, pentecost)) return addDays(lastSundayOfMay, 7);
  return lastSundayOfMay;
}

// Fête des pères en France : troisième dimanche de juin
export function fathersDayFr(year: number): Date {
  return nthWeekdayOfMonth(year, 5, 0, 3);
}

// --- Utilitaires de dates (heure locale, à minuit) ---

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

function sameDay(a: Date, b: Date): boolean {
  return a.getTime() === b.getTime();
}

function isBetween(date: Date, start: Date, end: Date): boolean {
  return date >= start && date <= end;
}

// 29 février fêté le 28 les années non bissextiles
function birthdayInYear(year: number, month: number, day: number): Date {
  const date = new Date(year, month, day);
  return date.getMonth() === month ? date : new Date(year, month, day - 1);
}

function lastWeekdayOfMonth(year: number, month: number, weekday: number): Date {
  const last = new Date(year, month + 1, 0);
  return addDays(last, -((last.getDay() - weekday + 7) % 7));
}

function nthWeekdayOfMonth(year: number, month: number, weekday: number, n: number): Date {
  const first = new Date(year, month, 1);
  const offset = (weekday - first.getDay() + 7) % 7;
  return new Date(year, month, 1 + offset + (n - 1) * 7);
}
