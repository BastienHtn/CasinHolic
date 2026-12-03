import { BETS, LIMITS, SOFT_CULSEC, betWins, numberColor } from '../../shared/game-data.ts';
import { pick, randInt } from '../util.ts';
import { clampInt, type Game, type Player, type Room } from './game.ts';

interface Bet { key: string; amount: number }
type Status = 'win' | 'lose' | 'prison' | 'refund' | 'prisonLost';
interface Outcome { drink: number; give: number; culsec: number; details: { key: string; amount: number; status: Status; value: number }[] }

export const MAX_STAKE = LIMITS.rouletteTotal;
const SPIN_MS = 9000;

export class RouletteGame implements Game {
  id = 'roulette' as const;
  phase: 'bet' | 'spin' | 'result' = 'bet';
  spin = 0;
  bets = new Map<string, Bet[]>();
  prison = new Map<string, Bet[]>(); // mises bloquées par un zéro
  locked = new Set<string>();
  autoBets = new Set<string>();
  result = -1;
  spinStartedAt = 0;
  outcomes = new Map<string, Outcome>();
  history: number[] = [];

  constructor(private room: Room, private rounds: number) {}

  start() {
    this.nextSpin();
  }

  private nextSpin() {
    this.spin++;
    this.phase = 'bet';
    this.bets.clear();
    this.locked.clear();
    this.autoBets.clear();
    this.outcomes.clear();
    this.result = -1;
    this.room.after(35000, () => this.lock(), true);
  }

  /** Mode alcool : UN seul pari par tour, mise fixe de 1 (une mise perdue ne coûte rien, le choix porte sur la case). */
  get fixed() {
    return !this.room.soft;
  }
  get maxStake() {
    return this.fixed ? 1 : MAX_STAKE;
  }

  total(id: string) {
    return (this.bets.get(id) ?? []).reduce((s, b) => s + b.amount, 0);
  }

  action(p: Player, type: string, data: any) {
    if (this.phase !== 'bet' || this.locked.has(p.id)) return;
    if (type === 'bet:add') {
      const key = String(data.key);
      if (!BETS[key]) return;
      // pari unique : toucher une autre case déplace le pari
      if (this.fixed) return void this.bets.set(p.id, [{ key, amount: 1 }]);
      const amount = clampInt(data.amount, 1, LIMITS.rouletteBet);
      const list = this.bets.get(p.id) ?? [];
      const allowed = Math.min(amount, MAX_STAKE - this.total(p.id));
      if (allowed <= 0) return;
      const existing = list.find((b) => b.key === key);
      if (existing) existing.amount += allowed;
      else list.push({ key, amount: allowed });
      this.bets.set(p.id, list);
    }
    if (type === 'bet:remove') {
      this.bets.set(p.id, (this.bets.get(p.id) ?? []).filter((b) => b.key !== data.key));
    }
    if (type === 'bet:clear') this.bets.delete(p.id);
    if (type === 'bet:lock') {
      if (!this.total(p.id) && !this.prison.get(p.id)?.length) return;
      this.locked.add(p.id);
      if (this.room.active.every((x) => this.locked.has(x.id))) this.lock();
    }
  }

  private lock() {
    if (this.phase !== 'bet') return;
    for (const p of this.room.players) {
      if (!this.total(p.id) && !this.prison.get(p.id)?.length && p.connected) {
        this.bets.set(p.id, [{ key: pick(['rouge', 'noir', 'pair', 'impair', 'manque', 'passe']), amount: 1 }]);
        this.autoBets.add(p.id);
      }
      for (const b of this.bets.get(p.id) ?? []) this.room.stake(p, b.amount);
    }
    if (this.autoBets.size) this.room.toast(`🎩 La maison a misé 1 gorgée pour ${[...this.autoBets].map((id) => this.room.player(id)?.name).join(', ')}`);
    this.result = randInt(37);
    this.phase = 'spin';
    this.spinStartedAt = Date.now();
    this.room.players.forEach((p) => this.room.fx(p, 'buzz', { pattern: [60] }));
    this.room.after(SPIN_MS + 600, () => this.resolve());
  }

  private resolve() {
    const n = this.result;
    const last = this.spin >= this.rounds;
    this.history.unshift(n);
    const newPrison = new Map<string, Bet[]>();
    for (const p of this.room.players) {
      const o: Outcome = { drink: 0, give: 0, culsec: 0, details: [] };
      // mises en prison du tour précédent
      for (const b of this.prison.get(p.id) ?? []) {
        if (n !== 0 && betWins(b.key, n)) o.details.push({ key: b.key, amount: b.amount, status: 'refund', value: 0 });
        else {
          // prison perdue (seconde chance gâchée) : 1 gorgée forfaitaire en mode alcool
          const v = this.room.loseBet(p, b.amount * 2);
          o.drink += v;
          o.details.push({ key: b.key, amount: b.amount, status: 'prisonLost', value: v });
        }
      }
      for (const b of this.bets.get(p.id) ?? []) {
        const info = BETS[b.key];
        if (betWins(b.key, n)) {
          if (info.payout === 'culsec' && this.room.soft) {
            const v = this.room.win(p, b.amount * SOFT_CULSEC);
            o.give += v;
            o.details.push({ key: b.key, amount: b.amount, status: 'win', value: v });
            this.room.toast(`👑 ${p.name} touche le PLEIN sur le ${n} ! +${v} jetons`);
          } else if (info.payout === 'culsec') {
            o.culsec += this.room.winCulSec(p);
            p.immune = 2; // le Patron : intouchable pour cette distribution et la suivante
            o.details.push({ key: b.key, amount: b.amount, status: 'win', value: 0 });
            this.room.toast(`👑 ${p.name} touche le PLEIN sur le ${n} ! Cul sec à imposer et immunité`);
          } else {
            const v = this.room.win(p, b.amount * info.payout);
            o.give += v;
            o.details.push({ key: b.key, amount: b.amount, status: 'win', value: v });
          }
        } else if (n === 0 && info.simple && !last && !this.fixed) {
          // prison (mode soft seulement) : en mode alcool le zéro fait simplement perdre les chances simples
          newPrison.set(p.id, [...(newPrison.get(p.id) ?? []), b]);
          o.details.push({ key: b.key, amount: b.amount, status: 'prison', value: 0 });
        } else {
          const v = this.room.loseBet(p, b.amount);
          o.drink += v;
          o.details.push({ key: b.key, amount: b.amount, status: 'lose', value: v });
        }
      }
      if (o.details.length) {
        this.outcomes.set(p.id, o);
        this.room.fx(p, o.give || o.culsec ? 'win' : o.drink ? 'lose' : 'neutral');
      }
    }
    this.prison = newPrison;
    this.phase = 'result';
    this.room.after(5500, () => this.room.distribute(() => (this.spin < this.rounds ? this.nextSpin() : this.room.gameDone())), true);
  }

  hostView() {
    const bets: any[] = [];
    for (const [pid, list] of this.bets) list.forEach((b) => bets.push({ pid, ...b }));
    if (this.phase !== 'result') for (const [pid, list] of this.prison) list.forEach((b) => bets.push({ pid, ...b, prison: true }));
    return {
      phase: this.phase, spin: this.spin, rounds: this.rounds, bets,
      locked: [...this.locked], auto: [...this.autoBets], fixed: this.fixed,
      result: this.phase === 'bet' ? null : this.result,
      color: this.phase === 'bet' ? null : numberColor(this.result),
      spinMs: SPIN_MS, spinElapsed: this.phase === 'spin' ? Date.now() - this.spinStartedAt : null,
      outcomes: this.phase === 'result' ? Object.fromEntries(this.outcomes) : null,
      history: this.history.slice(0, 12),
    };
  }

  playerView(p: Player) {
    const showResult = this.phase === 'result';
    return {
      phase: this.phase, spin: this.spin, rounds: this.rounds, maxStake: this.maxStake, fixed: this.fixed,
      bets: this.bets.get(p.id) ?? [], prison: this.phase === 'result' ? [] : this.prison.get(p.id) ?? [], total: this.total(p.id),
      locked: this.locked.has(p.id),
      result: showResult ? this.result : null, color: showResult ? numberColor(this.result) : null,
      outcome: showResult ? this.outcomes.get(p.id) ?? null : null,
      history: this.history.slice(0, 8),
    };
  }
}
