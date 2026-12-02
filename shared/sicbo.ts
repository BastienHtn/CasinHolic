// Sic Bo : 3 dés secoués dans un gobelet. Partagé serveur / TV / téléphone.
import type { Payout } from './game-data.ts';

export interface SicBoBet { key: string; label: string; short: string; payout: Payout; hint: string }

/** Gain d'un « total exact » selon sa rareté. */
export const TOTAL_PAYOUT: Record<number, Payout> = {
  4: 'culsec', 17: 'culsec',
  5: 5, 16: 5, 6: 5, 15: 5,
  7: 3, 14: 3, 8: 3, 13: 3,
  9: 2, 12: 2, 10: 2, 11: 2,
};
export const DOUBLE_PAYOUT = 4;

function build() {
  const b: Record<string, SicBoBet> = {};
  const add = (key: string, label: string, short: string, payout: Payout, hint: string) => (b[key] = { key, label, short, payout, hint });
  add('petit', 'Petit (4 à 10)', 'PETIT', 1, 'total 4 à 10, perdu sur un triple');
  add('grand', 'Grand (11 à 17)', 'GRAND', 1, 'total 11 à 17, perdu sur un triple');
  add('pair', 'Total pair', 'PAIR', 1, 'perdu sur un triple');
  add('impair', 'Total impair', 'IMPAIR', 1, 'perdu sur un triple');
  add('triple', 'Triple (3 dés identiques)', 'TRIPLE', 'culsec', 'n’importe quel triple : CUL SEC');
  for (let n = 1; n <= 6; n++) add('c' + n, `Chiffre ${n}`, String(n), 1, '×1 par dé qui montre ce chiffre');
  for (let n = 1; n <= 6; n++) add('d' + n, `Double ${n}`, `${n}${n}`, DOUBLE_PAYOUT, 'au moins deux dés');
  for (let t = 4; t <= 17; t++) add('t' + t, `Total ${t}`, String(t), TOTAL_PAYOUT[t], 'somme exacte des 3 dés');
  return b;
}
export const SICBO_BETS = build();

export const diceTotal = (d: number[]) => d[0] + d[1] + d[2];
export const isTriple = (d: number[]) => d[0] === d[1] && d[1] === d[2];

/** Ce que rapporte un pari : 0 = perdu, n = multiplicateur, 'culsec'. */
export function sicboPay(key: string, d: number[]): Payout {
  const t = diceTotal(d);
  const tri = isTriple(d);
  if (key === 'petit') return !tri && t <= 10 ? 1 : 0;
  if (key === 'grand') return !tri && t >= 11 ? 1 : 0;
  if (key === 'pair') return !tri && t % 2 === 0 ? 1 : 0;
  if (key === 'impair') return !tri && t % 2 === 1 ? 1 : 0;
  if (key === 'triple') return tri ? 'culsec' : 0;
  const n = Number(key.slice(1));
  if (key[0] === 'c') return d.filter((x) => x === n).length;
  if (key[0] === 'd') return d.filter((x) => x === n).length >= 2 ? DOUBLE_PAYOUT : 0;
  if (key[0] === 't') return t === n ? TOTAL_PAYOUT[n] : 0;
  return 0;
}

/** Faces de dé en caractères (⚀…⚅). */
export const DIE_GLYPH = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];

/**
 * Déroulé du lancer (en secondes depuis le début de la phase « roll »), identique en 2D et en 3D :
 * présentation des dés → dans le gobelet → secousse → lancer → roulade → révélation.
 */
export const ROLL = { present: 0, load: 1.2, close: 2.2, shake: 2.5, throw: 4.7, land: 5.4, rest: 7.0, end: 8.6 };
export const SICBO_ROLL_MS = ROLL.end * 1000;
