// Données de jeu partagées entre serveur, écran TV et téléphones.

export type GameId = 'roulette' | 'slots' | 'bouchon' | 'course' | 'blackjack' | 'sicbo' | 'pachinko' | 'guichet' | 'bar';

export const GAME_INFO: Record<GameId, { name: string; icon: string; tagline: string; unit: string }> = {
  roulette: { name: 'La Roulette', icon: '🎡', tagline: 'Mise tes gorgées, la bille décide.', unit: 'tours de roue' },
  slots: { name: 'La Machine à sous', icon: '🎰', tagline: 'Chacun son tour, remplis ta cagnotte.', unit: 'tours par joueur' },
  bouchon: { name: 'Le Bouchon', icon: '🍾', tagline: 'Garde le pouce appuyé… lâche avant que ça saute !', unit: 'bouteilles' },
  course: { name: 'La Course', icon: '🏇', tagline: 'Parie sur le bon canasson.', unit: 'courses' },
  blackjack: { name: 'Le Black Jack', icon: '🃏', tagline: 'Approche-toi de 21 sans sauter… et bats la banque.', unit: 'mains' },
  sicbo: { name: 'Le Sic Bo', icon: '🎲', tagline: 'Trois dés dans le gobelet : parie sur le tirage.', unit: 'lancers' },
  pachinko: { name: 'Le Pachinko', icon: '🔮', tagline: '10 billes, une seule molette : vise les tulipes.', unit: 'manches' },
  guichet: { name: 'Le Guichet', icon: '💵', tagline: 'Le croupier annonce une somme : le plus rapide à la payer gagne.', unit: 'sommes' },
  bar: { name: 'Le Bar', icon: '🍹', tagline: 'Un client commande un cocktail : sers-le le premier, dans le bon ordre.', unit: 'cocktails' },
};

export const DEFAULT_ROUNDS: Record<GameId, number> = { roulette: 3, slots: 4, bouchon: 2, course: 2, blackjack: 2, sicbo: 3, pachinko: 1, guichet: 4, bar: 4 };

/** Plafonds de mise (en gorgées). Calibrés pour qu'une soirée par défaut tourne autour de 30 gorgées max par joueur. */
export const LIMITS = {
  rouletteBet: 2, // par pari
  rouletteTotal: 3, // total par tour
  bouchonBet: 2,
  courseBet: 3,
  sicboBet: 2, // par pari
  sicboTotal: 3, // total par lancer
  daredevilBonus: 1,
};

export const AVATARS = ['🦊', '🐸', '🐼', '🦁', '🐙', '🦄', '🐯', '🐵', '🐧', '🐻', '🐨', '🦖', '🐷', '🐰', '🦉', '🐲', '👽', '🤠', '🦩', '🐝'];
export const COLORS = ['#ff4d6d', '#ffb703', '#3ddc97', '#4cc9f0', '#b388ff', '#ff8fab', '#f77f00', '#90e0ef', '#c0f03c', '#ffd6a5', '#e0aaff', '#06d6a0'];

export const INTENSITIES = [
  { id: 'apero', label: 'Apéro', mult: 0.5 },
  { id: 'soiree', label: 'Soirée', mult: 1 },
  { id: 'fin', label: 'Fin de soirée', mult: 2 },
] as const;

/** Nombre max de gorgées qu'un joueur peut recevoir dans une même distribution. */
export const RECEIVE_CAP = 4;

// ---------------------------------------------------------------- Roulette
export const WHEEL_ORDER = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
export const REDS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
export const numberColor = (n: number) => (n === 0 ? 'vert' : REDS.has(n) ? 'rouge' : 'noir');

export type Payout = number | 'culsec';
export interface BetInfo { key: string; label: string; short: string; payout: Payout; simple: boolean; numbers: number[] }

const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const ALL = range(1, 36);

function buildBets(): Record<string, BetInfo> {
  const b: Record<string, BetInfo> = {};
  const add = (key: string, label: string, short: string, payout: Payout, simple: boolean, numbers: number[]) =>
    (b[key] = { key, label, short, payout, simple, numbers });
  add('rouge', 'Rouge', 'Rouge', 1, true, ALL.filter((n) => REDS.has(n)));
  add('noir', 'Noir', 'Noir', 1, true, ALL.filter((n) => !REDS.has(n)));
  add('pair', 'Pair', 'Pair', 1, true, ALL.filter((n) => n % 2 === 0));
  add('impair', 'Impair', 'Impair', 1, true, ALL.filter((n) => n % 2 === 1));
  add('manque', 'Manque (1-18)', '1-18', 1, true, range(1, 18));
  add('passe', 'Passe (19-36)', '19-36', 1, true, range(19, 36));
  for (let d = 1; d <= 3; d++) add('d' + d, `${d === 1 ? '1re' : d + 'e'} douzaine (${(d - 1) * 12 + 1}-${d * 12})`, `D${d}`, 2, false, range((d - 1) * 12 + 1, d * 12));
  for (let c = 1; c <= 3; c++) add('c' + c, `Colonne ${c}`, `C${c}`, 2, false, ALL.filter((n) => (n - c) % 3 === 0));
  for (let s = 1; s <= 6; s++) add('s' + s, `Sixain ${(s - 1) * 6 + 1}-${s * 6}`, `${(s - 1) * 6 + 1}-${s * 6}`, 4, false, range((s - 1) * 6 + 1, s * 6));
  for (let n = 0; n <= 36; n++) add('n' + n, `Plein ${n}`, String(n), 'culsec', false, [n]);
  return b;
}
export const BETS = buildBets();
export const betWins = (key: string, n: number) => BETS[key]?.numbers.includes(n) ?? false;
/**
 * Mode soft (sans alcool) : un « cul sec » devient un gain de SOFT_CULSEC × la mise
 * (plein à la roulette, triple au sic bo, gros outsider de la course…).
 */
export const SOFT_CULSEC = 8;
/** Mode soft : tapis de départ de chaque joueur. */
export const SOFT_START = 30;
let softLabels = false;
/** Les écrans passent en libellés « jetons » (appelé par la TV / le téléphone selon le réglage du salon). */
export const setSoftLabels = (on: boolean) => (softLabels = on);
/** Ce que rapporte un pari : « 2 🍺 » (gorgées à distribuer) en mode alcool, « ×2 » (multiplicateur de mise) en mode soft. */
export const payoutLabel = (p: Payout) => (p === 'culsec' ? (softLabels ? `×${SOFT_CULSEC}` : 'CUL SEC') : softLabels ? `×${p}` : `${p} 🍺`);

// ---------------------------------------------------------------- Slots
export type SymbolId = 'cherry' | 'lemon' | 'bell' | 'diamond' | 'seven' | 'beer' | 'skull';
export const SYMBOLS: Record<SymbolId, { glyph: string; weight: number; triple: string }> = {
  cherry: { glyph: '🍒', weight: 6, triple: '+2' },
  lemon: { glyph: '🍋', weight: 5, triple: '+3' },
  bell: { glyph: '🔔', weight: 4, triple: '+4' },
  diamond: { glyph: '💎', weight: 3, triple: '+6' },
  seven: { glyph: '7', weight: 1.4, triple: 'JACKPOT' },
  beer: { glyph: '🍺', weight: 2, triple: 'bois 2' },
  skull: { glyph: '💀', weight: 2, triple: 'cul sec' },
};
export const SYMBOL_IDS = Object.keys(SYMBOLS) as SymbolId[];
/** Gains de base (intensité « Soirée »), du plus fréquent au plus rare : une paire rapporte toujours moins qu'un triple. */
export const PAIR_GAIN = 1;
export const TRIPLE_GAIN: Partial<Record<SymbolId, number>> = { cherry: 2, lemon: 3, bell: 4, diamond: 6 };
/** Jackpot quand personne n'a encore de cagnotte à voler. */
export const JACKPOT_GAIN = 8;

// ---------------------------------------------------------------- Course
export const HORSES = [
  { name: 'Mojito Express', color: '#3ddc97' },
  { name: 'Tequila Paf', color: '#ffb703' },
  { name: 'Spritz Turbo', color: '#f77f00' },
  { name: 'Petit Jaune', color: '#ffe66d' },
  { name: "Ti'Punch Fusée", color: '#ff4d6d' },
  { name: 'Rosé Tempête', color: '#ff8fab' },
];
/** Paliers de cote : probabilité de victoire → gain. Répartis au hasard à chaque course. */
export const HORSE_TIERS: { p: number; payout: Payout }[] = [
  { p: 0.3, payout: 1 },
  { p: 0.24, payout: 1 },
  { p: 0.18, payout: 2 },
  { p: 0.13, payout: 3 },
  { p: 0.09, payout: 4 },
  { p: 0.06, payout: 'culsec' },
];

// ---------------------------------------------------------------- Événements entre les tables
export const EVENTS = {
  happyhour: { icon: '🍹', title: 'HAPPY HOUR', text: 'Tous les gains sont doublés à la prochaine table !' },
  tournee: { icon: '🍻', title: 'TOURNÉE DU PATRON', text: 'Tout le monde boit 1 gorgée. Santé !' },
  assurance: { icon: '🛡️', title: 'ASSURANCE', text: 'Le plus assoiffé reçoit un bouclier : les 3 prochaines gorgées reçues sont annulées.' },
  vengeance: { icon: '😈', title: 'VENGEANCE', text: 'Celui qui a le moins bu boit 3 gorgées. Pas de jaloux !' },
} as const;
export type EventId = keyof typeof EVENTS;
