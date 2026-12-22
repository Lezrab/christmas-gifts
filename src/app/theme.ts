export type Theme =
  | 'classic'
  | 'newyear'
  | 'valentine'
  | 'easter'
  | 'spring'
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
  'spring',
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
  spring: '🌷 Printemps',
  summer: '☀️ Été',
  halloween: '🎃 Halloween',
  christmas: '🎄 Noël',
  birthday: '🎈 Anniversaire',
};

// En mode auto, le thème dépend de la date (calendrier français) :
// - 1er → 6 janvier            : Nouvel An / Épiphanie
// - 1er → 14 février           : Saint-Valentin
// - Pâques - 14 j → lundi de Pâques : Pâques
// - 20 mars → 20 juin          : Printemps (sauf autour de Pâques)
// - 21 juin → 31 août          : Été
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

  if ((month === 2 && day >= 20) || month === 3 || month === 4 || (month === 5 && day <= 20)) return 'spring';
  if (month >= 5 && month <= 7) return 'summer';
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

// Date de remise habituelle d'un cadeau acheté aujourd'hui : le prochain Noël ou le prochain
// anniversaire (le plus proche, aujourd'hui compris), au format AAAA-MM-JJ.
// La base fait le même calcul (gift_reveal_date) quand aucune date n'est choisie.
export function nextOccasion(today: string, birthday?: string | null): string {
  const [year, month, day] = today.split('-').map(Number);
  const from = new Date(year, month - 1, day);
  const next = (m: number, d: number) => {
    const thisYear = birthdayInYear(year, m, d);
    return thisYear >= from ? thisYear : birthdayInYear(year + 1, m, d);
  };
  const dates = [next(11, 25)];
  const match = birthday && /^\d{4}-(\d{2})-(\d{2})/.exec(birthday);
  if (match) dates.push(next(Number(match[1]) - 1, Number(match[2])));
  const soonest = dates.reduce((a, b) => (b < a ? b : a));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${soonest.getFullYear()}-${pad(soonest.getMonth() + 1)}-${pad(soonest.getDate())}`;
}

// Un cadeau est révélé à son destinataire le jour de sa date de remise, à partir de 20 h (heure de Paris).
// Renvoie le dernier jour déjà révélé (AAAA-MM-JJ) : aujourd'hui à partir de 20 h, sinon la veille.
// La base fait le même calcul (reveal_today, 20270103_revelation_20h.sql).
export const REVEAL_HOUR = 20;

export function revealedUntil(now = new Date()): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Paris',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  const day = new Date(Date.UTC(Number(parts['year']), Number(parts['month']) - 1, Number(parts['day'])));
  if (Number(parts['hour']) < REVEAL_HOUR) day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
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

// --- Utilitaires de dates (heure locale, à minuit) ---

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

function isBetween(date: Date, start: Date, end: Date): boolean {
  return date >= start && date <= end;
}

// 29 février fêté le 28 les années non bissextiles
function birthdayInYear(year: number, month: number, day: number): Date {
  const date = new Date(year, month, day);
  return date.getMonth() === month ? date : new Date(year, month, day - 1);
}
