// Cartes et calcul des mains de Black Jack (partagé serveur / TV / téléphone).

export type Suit = '♠' | '♥' | '♦' | '♣';
export type Rank = 'A' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | 'J' | 'Q' | 'K';
export interface Card { r: Rank; s: Suit }

export const SUITS: Suit[] = ['♠', '♥', '♦', '♣'];
export const RANKS: Rank[] = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
export const isRed = (s: Suit) => s === '♥' || s === '♦';

/** Total d'une main : les As valent 11 tant que ça ne fait pas sauter. `soft` = un As compte encore 11. */
export function handValue(cards: (Card | null)[]) {
  let total = 0;
  let aces = 0;
  for (const c of cards) {
    if (!c) continue;
    if (c.r === 'A') {
      aces++;
      total += 11;
    } else total += c.r === 'J' || c.r === 'Q' || c.r === 'K' ? 10 : Number(c.r);
  }
  while (total > 21 && aces) {
    total -= 10;
    aces--;
  }
  return { total, soft: aces > 0 };
}

export const isBlackjack = (cards: (Card | null)[]) => cards.length === 2 && handValue(cards).total === 21;

/** Gains en gorgées (avant intensité) : gagné = mise ×1, Black Jack = mise ×2, égalité = rien. */
export const BJ_PAY = { win: 1, blackjack: 3 }; // gorgées à distribuer (pas de mise)
/** La banque tire jusqu'à 17 (elle s'arrête sur tous les 17). */
export const DEALER_STANDS = 17;
