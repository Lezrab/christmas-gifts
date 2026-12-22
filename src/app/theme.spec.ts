import {
  easterSunday,
  isBirthdaySoon,
  nextOccasion,
  resolveTheme,
  revealedUntil,
} from './theme';

describe('révélation à 20 h (heure de Paris)', () => {
  it('le jour même à partir de 20 h, sinon la veille', () => {
    expect(revealedUntil(new Date('2026-12-25T18:59:00Z'))).toBe('2026-12-24'); // 19 h 59 à Paris
    expect(revealedUntil(new Date('2026-12-25T19:00:00Z'))).toBe('2026-12-25'); // 20 h à Paris
    expect(revealedUntil(new Date('2026-12-25T23:30:00Z'))).toBe('2026-12-25'); // 0 h 30 le 26 à Paris : le 25 reste révélé
    expect(revealedUntil(new Date('2027-01-01T10:00:00Z'))).toBe('2026-12-31'); // Passage d'année
    expect(revealedUntil(new Date('2027-07-14T18:00:00Z'))).toBe('2027-07-14'); // Heure d'été : 20 h à Paris
  });
});

describe('date de remise habituelle', () => {
  it('le prochain Noël ou anniversaire, le plus proche', () => {
    expect(nextOccasion('2026-12-22')).toBe('2026-12-25');
    expect(nextOccasion('2026-12-25')).toBe('2026-12-25'); // Aujourd'hui compris
    expect(nextOccasion('2026-12-26')).toBe('2027-12-25');
    expect(nextOccasion('2026-12-22', '1990-12-23')).toBe('2026-12-23');
    expect(nextOccasion('2026-12-26', '1990-03-02')).toBe('2027-03-02');
    expect(nextOccasion('2027-01-10', '2000-02-29')).toBe('2027-02-28'); // Pas d'année bissextile
  });
});

const d = (iso: string) => {
  const [y, m, day] = iso.split('-').map(Number);
  return new Date(y, m - 1, day, 12);
};
const iso = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

describe('dates des fêtes', () => {
  it('calcule Pâques', () => {
    expect(iso(easterSunday(2025))).toBe('2025-04-20');
    expect(iso(easterSunday(2026))).toBe('2026-04-05');
    expect(iso(easterSunday(2027))).toBe('2027-03-28');
  });
});

describe('resolveTheme', () => {
  it('respecte un thème forcé', () => {
    expect(resolveTheme('summer', d('2026-12-20'))).toBe('summer');
  });

  it.each([
    ['2026-01-01', 'newyear'],
    ['2026-01-06', 'newyear'],
    ['2026-01-07', 'classic'],
    ['2026-02-01', 'valentine'],
    ['2026-02-14', 'valentine'],
    ['2026-02-15', 'classic'],
    ['2026-03-19', 'classic'],
    ['2026-03-20', 'spring'],
    ['2026-03-22', 'easter'], // Pâques 2026 : 5 avril
    ['2026-04-06', 'easter'], // lundi de Pâques
    ['2026-04-07', 'spring'],
    ['2026-06-20', 'spring'],
    ['2026-06-21', 'summer'],
    ['2026-08-31', 'summer'],
    ['2026-09-15', 'classic'],
    ['2026-10-31', 'halloween'],
    ['2026-11-14', 'classic'],
    ['2026-11-15', 'christmas'],
    ['2026-12-31', 'christmas'],
  ])('%s → %s', (date, theme) => {
    expect(resolveTheme('auto', d(date))).toBe(theme);
  });
});

describe('isBirthdaySoon', () => {
  it("détecte l'anniversaire dans les 7 jours", () => {
    expect(isBirthdaySoon('1990-12-25', d('2026-12-20'))).toBe(true);
    expect(isBirthdaySoon('1990-12-28', d('2026-12-20'))).toBe(false);
    expect(isBirthdaySoon('1990-12-21', d('2026-12-22'))).toBe(true); // lendemain
    expect(isBirthdaySoon('1990-12-19', d('2026-12-22'))).toBe(false);
  });

  it('gère le passage du 31 décembre et le 29 février', () => {
    expect(isBirthdaySoon('1990-01-02', d('2026-12-29'))).toBe(true);
    expect(isBirthdaySoon('2000-02-29', d('2027-02-25'))).toBe(true);
    expect(isBirthdaySoon(null, d('2026-12-20'))).toBe(false);
  });
});
