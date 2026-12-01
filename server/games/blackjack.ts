import { LIMITS } from '../../shared/game-data.ts';
import { BJ_PAY, DEALER_STANDS, RANKS, SUITS, handValue, isBlackjack, type Card } from '../../shared/blackjack.ts';
import { shuffle } from '../util.ts';
import { clampInt, type Game, type Player, type Room } from './game.ts';

type Status = 'play' | 'stand' | 'bust' | 'blackjack';
interface Hand { pid: string; cards: Card[]; bet: number; status: Status; doubled: boolean }
type Result = 'win' | 'blackjack' | 'push' | 'lose' | 'bust';

const CARD_MS = 420; // rythme de distribution (animation TV)

/**
 * Black Jack à la table Casinholic.
 * Mise 1–3 gorgées → 2 cartes chacun, la banque en a une cachée → chacun son tour : Carte / Stop / Doubler
 * → la banque retourne sa carte et tire jusqu'à 17 → gagné = tu distribues ta mise, Black Jack = mise ×2,
 * égalité = rien, perdu ou sauté = tu bois ta mise.
 */
export class BlackjackGame implements Game {
  id = 'blackjack' as const;
  phase: 'bet' | 'deal' | 'turn' | 'dealer' | 'result' = 'bet';
  round = 0;
  bets = new Map<string, number>();
  locked = new Set<string>();
  auto = new Set<string>();
  shoe: Card[] = [];
  hands: Hand[] = [];
  dealer: Card[] = [];
  hidden = true;
  turnIndex = -1;
  outcome: Record<string, { give: number; drink: number; result: Result }> = {};

  constructor(private room: Room, private rounds: number) {}

  start() {
    this.nextHand();
  }

  private nextHand() {
    this.round++;
    this.phase = 'bet';
    this.bets.clear();
    this.locked.clear();
    this.auto.clear();
    this.hands = [];
    this.dealer = [];
    this.hidden = true;
    this.turnIndex = -1;
    this.outcome = {};
    // sabot de 2 jeux, rebattu à chaque main
    this.shoe = shuffle([0, 1].flatMap(() => SUITS.flatMap((s) => RANKS.map((r) => ({ r, s })))));
    this.room.after(30000, () => this.deal(), true);
  }

  private draw() {
    return this.shoe.pop()!;
  }

  get active() {
    return this.phase === 'turn' ? this.hands[this.turnIndex] : undefined;
  }

  action(p: Player, type: string, data: any) {
    if (this.phase === 'bet' && !this.locked.has(p.id)) {
      if (type === 'bj:bet') this.bets.set(p.id, clampInt(data.amount, 1, LIMITS.blackjackBet));
      if (type === 'bj:lock') {
        if (!this.bets.has(p.id)) this.bets.set(p.id, 1);
        this.locked.add(p.id);
        if (this.room.active.every((x) => this.locked.has(x.id))) {
          this.room.clearTimer();
          this.deal();
        }
      }
      return;
    }
    const h = this.active;
    // seulement le joueur dont c'est le tour, et une seule décision par carte (pas de double clic)
    if (!h || h.pid !== p.id || h.status !== 'play') return;
    if (type === 'bj:hit') this.hit(h);
    if (type === 'bj:stand') this.stand(h);
    if (type === 'bj:double' && h.cards.length === 2 && !h.doubled) {
      this.room.stake(p, h.bet);
      h.bet *= 2;
      h.doubled = true;
      h.cards.push(this.draw());
      h.status = handValue(h.cards).total > 21 ? 'bust' : 'stand';
      this.afterMove(h);
    }
  }

  private hit(h: Hand) {
    h.cards.push(this.draw());
    const v = handValue(h.cards).total;
    if (v > 21) h.status = 'bust';
    else if (v === 21) h.status = 'stand';
    this.afterMove(h);
  }

  private stand(h: Hand) {
    if (h.status !== 'play') return;
    h.status = 'stand';
    this.afterMove(h);
  }

  /** Après un coup : on laisse l'animation de la carte se jouer puis on passe la main (ou on rejoue). */
  private afterMove(h: Hand) {
    const p = this.room.player(h.pid);
    if (h.status === 'bust') {
      this.room.fx(p, 'lose');
      this.room.toast(`💥 ${p?.name} saute avec ${handValue(h.cards).total} !`);
    }
    if (h.status === 'play') this.room.after(20000, () => this.stand(h), true);
    else this.room.after(h.status === 'bust' ? 1400 : 700, () => this.nextTurn());
  }

  private deal() {
    if (this.phase !== 'bet') return;
    for (const p of this.room.active) {
      if (!this.bets.has(p.id)) {
        this.bets.set(p.id, 1);
        this.auto.add(p.id);
      }
    }
    if (this.auto.size) this.room.toast(`🎩 La maison a misé 1 pour ${[...this.auto].map((id) => this.room.player(id)?.name).join(', ')}`);
    this.hands = [...this.bets].filter(([id]) => this.room.player(id)).map(([pid, bet]) => ({ pid, cards: [], bet, status: 'play' as Status, doubled: false }));
    for (const h of this.hands) this.room.stake(this.room.player(h.pid)!, h.bet);
    // distribution classique : une carte à chacun, une à la banque, puis la deuxième tournée (banque face cachée)
    for (let k = 0; k < 2; k++) {
      for (const h of this.hands) h.cards.push(this.draw());
      this.dealer.push(this.draw());
    }
    for (const h of this.hands) if (isBlackjack(h.cards)) h.status = 'blackjack';
    this.phase = 'deal';
    const ms = (this.hands.length + 1) * 2 * CARD_MS + 900;
    this.room.after(ms, () => this.nextTurn());
  }

  private nextTurn() {
    do this.turnIndex++;
    while (this.turnIndex < this.hands.length && this.hands[this.turnIndex].status !== 'play');
    if (this.turnIndex >= this.hands.length) return this.dealerPlays();
    const h = this.hands[this.turnIndex];
    const p = this.room.player(h.pid);
    this.phase = 'turn';
    this.room.fx(p, 'buzz', { pattern: [60, 60, 60] });
    this.room.after(p?.connected ? 20000 : 1200, () => this.stand(h), true);
  }

  private dealerPlays() {
    this.phase = 'dealer';
    this.hidden = false;
    const alive = this.hands.some((h) => h.status === 'stand');
    const step = () => {
      if (alive && handValue(this.dealer).total < DEALER_STANDS) {
        this.dealer.push(this.draw());
        this.room.after(1100, step);
      } else this.room.after(1300, () => this.resolve());
    };
    this.room.after(1300, step);
  }

  private resolve() {
    const d = handValue(this.dealer).total;
    const dealerBJ = isBlackjack(this.dealer);
    for (const h of this.hands) {
      const p = this.room.player(h.pid);
      if (!p) continue;
      const v = handValue(h.cards).total;
      let result: Result;
      if (h.status === 'bust') result = 'bust';
      else if (h.status === 'blackjack') result = dealerBJ ? 'push' : 'blackjack';
      else if (dealerBJ) result = 'lose';
      else if (d > 21 || v > d) result = 'win';
      else if (v === d) result = 'push';
      else result = 'lose';
      const o = { give: 0, drink: 0, result };
      if (result === 'win') o.give = this.room.win(p, h.bet * BJ_PAY.win);
      if (result === 'blackjack') o.give = this.room.win(p, h.bet * BJ_PAY.blackjack);
      if (result === 'lose' || result === 'bust') o.drink = this.room.lose(p, h.bet);
      this.outcome[h.pid] = o;
      this.room.fx(p, o.give ? 'win' : o.drink ? 'lose' : 'buzz');
    }
    this.phase = 'result';
    this.room.after(6500, () => this.room.distribute(() => (this.round < this.rounds ? this.nextHand() : this.room.gameDone())), true);
  }

  onDisconnect(p: Player) {
    const h = this.active;
    if (h && h.pid === p.id) this.room.after(800, () => this.stand(h));
  }

  private handView(h: Hand) {
    const v = handValue(h.cards);
    return { pid: h.pid, cards: h.cards, bet: h.bet, status: h.status, doubled: h.doubled, total: v.total, soft: v.soft };
  }

  private dealerView() {
    const cards = this.dealer.map((c, i) => (i === 1 && this.hidden ? null : c));
    return { cards, total: handValue(cards).total, blackjack: !this.hidden && isBlackjack(this.dealer) };
  }

  hostView() {
    return {
      phase: this.phase, round: this.round, rounds: this.rounds,
      bets: [...this.bets].map(([pid, amount]) => ({ pid, amount })), locked: [...this.locked],
      hands: this.hands.map((h) => this.handView(h)), dealer: this.dealerView(),
      active: this.active?.pid ?? null, outcome: this.phase === 'result' ? this.outcome : null,
    };
  }

  playerView(p: Player) {
    const h = this.hands.find((x) => x.pid === p.id);
    const act = this.active;
    return {
      phase: this.phase, round: this.round, rounds: this.rounds,
      bet: this.bets.get(p.id) ?? null, locked: this.locked.has(p.id),
      hand: h ? this.handView(h) : null, dealer: this.dealerView(),
      isActive: act?.pid === p.id, activeId: act?.pid ?? null,
      canDouble: act?.pid === p.id && act.cards.length === 2,
      outcome: this.phase === 'result' ? this.outcome[p.id] ?? null : null,
    };
  }
}
