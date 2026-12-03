import { LIMITS, SOFT_CULSEC } from '../../shared/game-data.ts';
import { SICBO_BETS, SICBO_ROLL_MS, diceTotal, isTriple, sicboPay } from '../../shared/sicbo.ts';
import { pick, randInt } from '../util.ts';
import { clampInt, type Game, type Player, type Room } from './game.ts';

interface Bet { key: string; amount: number }
interface Outcome { drink: number; give: number; culsec: number; details: { key: string; amount: number; win: boolean; value: number }[] }

export const SICBO_MAX = LIMITS.sicboTotal;

/** Sic Bo : tout le monde mise en même temps, puis 3 dés sont secoués dans le gobelet et jetés. */
export class SicBoGame implements Game {
  id = 'sicbo' as const;
  phase: 'bet' | 'roll' | 'result' = 'bet';
  round = 0;
  bets = new Map<string, Bet[]>();
  locked = new Set<string>();
  auto = new Set<string>();
  dice: number[] = [1, 1, 1];
  rollStartedAt = 0;
  outcomes = new Map<string, Outcome>();
  history: number[][] = [];

  constructor(private room: Room, private rounds: number) {}

  start() {
    this.next();
  }

  private next() {
    this.round++;
    this.phase = 'bet';
    this.bets.clear();
    this.locked.clear();
    this.auto.clear();
    this.outcomes.clear();
    this.room.after(35000, () => this.lock(), true);
  }

  /** Mode alcool : UN seul pari par lancer, mise fixe de 1 (le gain = la cote ; perdu = rien). */
  get fixed() {
    return !this.room.soft;
  }
  get maxStake() {
    return this.fixed ? 1 : SICBO_MAX;
  }

  total(id: string) {
    return (this.bets.get(id) ?? []).reduce((s, b) => s + b.amount, 0);
  }

  action(p: Player, type: string, data: any) {
    if (this.phase !== 'bet' || this.locked.has(p.id)) return;
    if (type === 'sicbo:add') {
      const key = String(data.key);
      if (!SICBO_BETS[key]) return;
      // pari unique : toucher une autre case déplace le pari
      if (this.fixed) return void this.bets.set(p.id, [{ key, amount: 1 }]);
      const list = this.bets.get(p.id) ?? [];
      const allowed = Math.min(clampInt(data.amount, 1, LIMITS.sicboBet), SICBO_MAX - this.total(p.id));
      if (allowed <= 0) return;
      const ex = list.find((b) => b.key === key);
      if (ex) {
        // pas plus que le plafond par case
        const add = Math.min(allowed, LIMITS.sicboBet - ex.amount);
        if (add <= 0) return;
        ex.amount += add;
      } else list.push({ key, amount: allowed });
      this.bets.set(p.id, list);
    }
    if (type === 'sicbo:remove') this.bets.set(p.id, (this.bets.get(p.id) ?? []).filter((b) => b.key !== data.key));
    if (type === 'sicbo:lock') {
      if (!this.total(p.id)) return;
      this.locked.add(p.id);
      if (this.room.active.every((x) => this.locked.has(x.id))) this.lock();
    }
  }

  private lock() {
    if (this.phase !== 'bet') return;
    for (const p of this.room.players) {
      if (!this.total(p.id) && p.connected) {
        this.bets.set(p.id, [{ key: pick(['petit', 'grand', 'pair', 'impair']), amount: 1 }]);
        this.auto.add(p.id);
      }
      for (const b of this.bets.get(p.id) ?? []) this.room.stake(p, b.amount);
    }
    if (this.auto.size) this.room.toast(`🎩 La maison a misé 1 gorgée pour ${[...this.auto].map((id) => this.room.player(id)?.name).join(', ')}`);
    this.dice = [1 + randInt(6), 1 + randInt(6), 1 + randInt(6)];
    this.phase = 'roll';
    this.rollStartedAt = Date.now();
    this.room.players.forEach((p) => this.room.fx(p, 'buzz', { pattern: [40, 60, 40, 60, 40] }));
    this.room.after(SICBO_ROLL_MS + 300, () => this.resolve());
  }

  private resolve() {
    const d = this.dice;
    this.history.unshift([...d]);
    if (isTriple(d)) this.room.toast(`🎲 TRIPLE ${d[0]} ! Les paris simples sont perdus`);
    for (const p of this.room.players) {
      const list = this.bets.get(p.id);
      if (!list?.length) continue;
      const o: Outcome = { drink: 0, give: 0, culsec: 0, details: [] };
      for (const b of list) {
        const raw = sicboPay(b.key, d);
        const pay = raw === 'culsec' && this.room.soft ? SOFT_CULSEC : raw;
        if (pay === 'culsec') {
          o.culsec += this.room.winCulSec(p);
          o.details.push({ key: b.key, amount: b.amount, win: true, value: 0 });
        } else if (pay > 0) {
          const v = this.room.win(p, b.amount * pay);
          o.give += v;
          o.details.push({ key: b.key, amount: b.amount, win: true, value: v });
        } else {
          const v = this.room.loseBet(p, b.amount);
          o.drink += v;
          o.details.push({ key: b.key, amount: b.amount, win: false, value: v });
        }
      }
      this.outcomes.set(p.id, o);
      this.room.fx(p, o.give || o.culsec ? 'win' : 'lose');
    }
    this.phase = 'result';
    this.room.after(6000, () => this.room.distribute(() => (this.round < this.rounds ? this.next() : this.room.gameDone())), true);
  }

  hostView() {
    const bets: any[] = [];
    for (const [pid, list] of this.bets) list.forEach((b) => bets.push({ pid, ...b }));
    const show = this.phase !== 'bet';
    return {
      phase: this.phase, round: this.round, rounds: this.rounds, bets, locked: [...this.locked], auto: [...this.auto], fixed: this.fixed,
      dice: show ? this.dice : null, total: show ? diceTotal(this.dice) : null,
      rollElapsed: this.phase === 'roll' ? Date.now() - this.rollStartedAt : null,
      outcomes: this.phase === 'result' ? Object.fromEntries(this.outcomes) : null,
      history: this.history.slice(0, 8),
    };
  }

  playerView(p: Player) {
    const res = this.phase === 'result';
    return {
      phase: this.phase, round: this.round, rounds: this.rounds, maxStake: this.maxStake, fixed: this.fixed,
      bets: this.bets.get(p.id) ?? [], total: this.total(p.id), locked: this.locked.has(p.id),
      dice: res ? this.dice : null, outcome: res ? this.outcomes.get(p.id) ?? null : null,
      history: this.history.slice(0, 6),
    };
  }
}
