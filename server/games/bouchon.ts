import { LIMITS } from '../../shared/game-data.ts';
import { rand } from '../util.ts';
import { clampInt, type Game, type Player, type Room } from './game.ts';

/** Vitesse de montée du multiplicateur : m(t) = e^(K·t), t en secondes. ×2 vers 6 s, ×3 vers 9,5 s. */
export const BOUCHON_K = 0.115; // un peu plus lent : le suspense a le temps de monter
// Loi du point d'éclatement (voir launch) : 5 % de bouchons qui sautent d'entrée, sinon P(dépasser ×m) = 1,5 / m.
const CRASH_SCALE = 1.5;
const INSTANT_POP = 0.05;
export const multAt = (ms: number) => Math.floor(Math.exp((BOUCHON_K * ms) / 1000) * 100) / 100;

export class BouchonGame implements Game {
  id = 'bouchon' as const;
  phase: 'bet' | 'ready' | 'rising' | 'crashed' = 'bet';
  round = 0;
  bets: Record<string, number> = {};
  locked = new Set<string>();
  holding = new Set<string>();
  participants = new Set<string>();
  cashed: Record<string, number> = {};
  noThumb: string[] = [];
  crashAt = 1;
  risingSince = 0;
  crashTimer: NodeJS.Timeout | null = null;
  outcome: Record<string, { give: number; drink: number; bonus: boolean }> = {};
  daredevil: string | null = null;
  history: number[] = [];

  constructor(private room: Room, private rounds: number) {}

  start() {
    this.nextRound();
  }

  private nextRound() {
    this.round++;
    this.phase = 'bet';
    this.bets = {};
    this.locked.clear();
    this.holding.clear();
    this.participants.clear();
    this.cashed = {};
    this.outcome = {};
    this.noThumb = [];
    this.daredevil = null;
    this.room.active.forEach((p) => (this.bets[p.id] = 1));
    this.room.after(25000, () => this.ready(), true);
  }

  action(p: Player, type: string, data: any) {
    if (type === 'bouchon:bet' && this.phase === 'bet' && !this.locked.has(p.id)) this.bets[p.id] = clampInt(data.amount, 1, LIMITS.bouchonBet);
    if (type === 'bouchon:lock' && this.phase === 'bet') {
      this.bets[p.id] ??= 1;
      this.locked.add(p.id);
      if (this.room.active.every((x) => this.locked.has(x.id))) this.ready();
    }
    if (type === 'bouchon:press' && (this.phase === 'ready' || this.phase === 'bet')) this.holding.add(p.id);
    if (type === 'bouchon:release') {
      if (this.phase === 'ready' || this.phase === 'bet') this.holding.delete(p.id);
      if (this.phase === 'rising' && this.participants.has(p.id) && !(p.id in this.cashed)) {
        const m = multAt(Date.now() - this.risingSince);
        if (m >= this.crashAt) return; // trop tard, ça a sauté
        this.cashed[p.id] = m;
        this.room.fx(p, 'win');
        if ([...this.participants].every((id) => id in this.cashed)) {
          // tout le monde a encaissé : on fait sauter le bouchon tout de suite
          if (this.crashTimer) clearTimeout(this.crashTimer);
          this.crashTimer = setTimeout(() => {
            this.crash(true);
            this.room.sync();
          }, 900);
        }
      }
    }
  }

  private ready() {
    if (this.phase !== 'bet') return;
    this.phase = 'ready';
    this.room.active.forEach((p) => (this.bets[p.id] ??= 1));
    this.room.after(6500, () => this.launch());
  }

  private launch() {
    this.phase = 'rising';
    // Loi « équitable » : pour tout objectif ×m ≥ 1,5, chances × gain = 0,95 × 1,5 ≈ 1,43 → aucun moment d'encaisser
    // n'est favorisé, viser ×2 ou ×10 rapporte autant en moyenne. Chances de passer : ×2 71 %, ×3 48 %, ×5 29 %, ×10 14 %.
    // Les 5 % de bouchons qui sautent d'entrée évitent un ×1,5 garanti (encaisser tout de suite serait gratuit).
    const u = rand();
    this.crashAt = rand() < INSTANT_POP ? 1 : Math.max(1, Math.min(30, Math.floor((CRASH_SCALE / (1 - u)) * 100) / 100));
    for (const p of this.room.players) {
      if (!(p.id in this.bets)) continue;
      this.room.stake(p, this.bets[p.id]);
      if (this.holding.has(p.id)) this.participants.add(p.id);
      else this.noThumb.push(p.id);
    }
    this.risingSince = Date.now();
    const ms = (Math.log(this.crashAt) / BOUCHON_K) * 1000;
    if (!this.participants.size) return this.crash(false);
    this.crashTimer = setTimeout(() => {
      this.crash(false);
      this.room.sync();
    }, Math.max(150, ms));
  }

  private crash(early: boolean) {
    if (this.phase !== 'rising') return;
    if (this.crashTimer) clearTimeout(this.crashTimer);
    this.crashTimer = null;
    this.phase = 'crashed';
    this.history.unshift(this.crashAt);
    const cashedIds = Object.keys(this.cashed);
    this.daredevil = cashedIds.length ? cashedIds.sort((a, b) => this.cashed[b] - this.cashed[a])[0] : null;
    for (const id of this.participants) {
      const p = this.room.player(id)!;
      const mise = this.bets[id];
      if (id in this.cashed) {
        const give = this.room.win(p, Math.round(mise * this.cashed[id]) + (id === this.daredevil && cashedIds.length > 1 ? LIMITS.daredevilBonus : 0));
        this.outcome[id] = { give, drink: 0, bonus: id === this.daredevil && cashedIds.length > 1 };
      } else {
        // trop gourmand : le bouchon saute alors qu'on appuie encore → on boit sa mise
        this.outcome[id] = { give: 0, drink: this.room.lose(p, mise), bonus: false };
        this.room.fx(p, 'pop');
      }
    }
    for (const id of this.noThumb) {
      const p = this.room.player(id);
      if (p) this.outcome[id] = { give: 0, drink: this.room.lose(p, 1), bonus: false };
    }
    if (this.noThumb.length) this.room.toast(`👎 Pas de pouce, pas de chocolat : ${this.noThumb.map((id) => this.room.player(id)?.name).join(', ')} ${this.noThumb.length > 1 ? 'boivent' : 'boit'} 1 gorgée`);
    this.room.after(early ? 5000 : 4500, () => this.room.distribute(() => (this.round < this.rounds ? this.nextRound() : this.room.gameDone())), true);
  }

  hostView() {
    return {
      phase: this.phase, round: this.round, rounds: this.rounds, bets: this.bets, locked: [...this.locked],
      holding: [...this.holding], participants: [...this.participants], cashed: this.cashed,
      risingElapsed: this.phase === 'rising' ? Date.now() - this.risingSince : null,
      k: BOUCHON_K, crashAt: this.phase === 'crashed' ? this.crashAt : null,
      outcome: this.phase === 'crashed' ? this.outcome : null, daredevil: this.phase === 'crashed' ? this.daredevil : null,
      history: this.history.slice(0, 10),
    };
  }

  playerView(p: Player) {
    return {
      phase: this.phase, round: this.round, rounds: this.rounds, bet: this.bets[p.id] ?? 1, locked: this.locked.has(p.id),
      holding: this.holding.has(p.id), participant: this.participants.has(p.id), cashed: this.cashed[p.id] ?? null,
      risingElapsed: this.phase === 'rising' ? Date.now() - this.risingSince : null, k: BOUCHON_K,
      crashAt: this.phase === 'crashed' ? this.crashAt : null, outcome: this.phase === 'crashed' ? this.outcome[p.id] ?? null : null,
    };
  }
}
