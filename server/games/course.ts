import { HORSES, HORSE_TIERS, LIMITS, SOFT_CULSEC, type Payout } from '../../shared/game-data.ts';
import { rand, randInt, shuffle, weighted } from '../util.ts';
import { clampInt, type Game, type Player, type Room } from './game.ts';

const STEPS = 40; // plus de changements de rythme sur une course plus longue
const WINNER_TIME = 13; // secondes (chevaux plus rapides)

interface Race { order: number[]; times: number[]; profiles: number[][]; duration: number }

/** Génère une course : ordre d'arrivée tiré selon les cotes, puis des profils de vitesse avec rebondissements. */
export function generateRace(probs: number[]): Race {
  const left = HORSES.map((_, i) => i);
  const order: number[] = [];
  while (left.length) {
    const i = weighted(left, (h) => probs[h]);
    order.push(i);
    left.splice(left.indexOf(i), 1);
  }
  const times: number[] = new Array(HORSES.length);
  let t = WINNER_TIME;
  order.forEach((h, k) => {
    if (k > 0) t += 0.06 + rand() * (k === 1 ? 0.22 : 0.45); // arrivées serrées
    times[h] = t;
  });
  const comeback = rand() < 0.3; // remontée finale : quelques courses seulement
  const profiles = HORSES.map((_, h) => {
    const speeds: number[] = [];
    let s = 0.9 + rand() * 0.25;
    for (let j = 0; j < STEPS; j++) {
      // variations douces : le peloton reste groupé et les chevaux se disputent la tête
      s = Math.max(0.75, Math.min(1.3, s + (rand() - 0.5) * 0.28));
      let v = s;
      if (h === order[0] && comeback) v *= 0.82 + (0.4 * j) / STEPS; // remontée fantastique
      if (h === order[order.length - 1] && !comeback && j < STEPS / 3) v *= 1.15; // le dernier part en trombe
      speeds.push(v);
    }
    const total = speeds.reduce((a, b) => a + b, 0);
    let acc = 0;
    return [0, ...speeds.map((v) => (acc += v) / total)].map((x) => Math.round(x * 10000) / 10000);
  });
  return { order, times: times.map((x) => Math.round(x * 100) / 100), profiles, duration: Math.max(...times) };
}

export class CourseGame implements Game {
  id = 'course' as const;
  phase: 'bet' | 'race' | 'result' = 'bet';
  round = 0;
  odds: { p: number; payout: Payout }[] = [];
  bets = new Map<string, { horse: number; amount: number }>();
  locked = new Set<string>();
  auto = new Set<string>();
  race: Race | null = null;
  raceStartedAt = 0;
  outcome: Record<string, { give: number; drink: number; culsec: number }> = {};

  constructor(private room: Room, private rounds: number) {}

  start() {
    this.nextRace();
  }

  private nextRace() {
    this.round++;
    this.phase = 'bet';
    this.odds = shuffle(HORSE_TIERS);
    this.bets.clear();
    this.locked.clear();
    this.auto.clear();
    this.race = null;
    this.outcome = {};
    this.room.after(35000, () => this.lock(), true);
  }

  action(p: Player, type: string, data: any) {
    if (this.phase !== 'bet' || this.locked.has(p.id)) return;
    if (type === 'course:bet') {
      const horse = clampInt(data.horse, 0, HORSES.length - 1);
      // mode alcool : mise fixe de 1 (gain = la cote, mauvais cheval = 1 gorgée)
      this.bets.set(p.id, { horse, amount: this.room.soft ? clampInt(data.amount, 1, LIMITS.courseBet) : 1 });
    }
    if (type === 'course:lock' && this.bets.has(p.id)) {
      this.locked.add(p.id);
      if (this.room.active.every((x) => this.locked.has(x.id))) this.lock();
    }
  }

  private lock() {
    if (this.phase !== 'bet') return;
    for (const p of this.room.active) {
      if (!this.bets.has(p.id)) {
        this.bets.set(p.id, { horse: randInt(HORSES.length), amount: 1 });
        this.auto.add(p.id);
      }
    }
    for (const [id, b] of this.bets) {
      const p = this.room.player(id);
      if (p) this.room.stake(p, b.amount);
    }
    if (this.auto.size) this.room.toast(`🎩 La maison a parié pour ${[...this.auto].map((id) => this.room.player(id)?.name).join(', ')}`);
    this.race = generateRace(this.odds.map((o) => o.p));
    this.phase = 'race';
    this.raceStartedAt = Date.now() + 3500; // 3‑2‑1 avant le départ
    this.room.after(3500 + this.race.duration * 1000 + 1500, () => this.resolve());
  }

  private resolve() {
    const winner = this.race!.order[0];
    for (const [id, b] of this.bets) {
      const p = this.room.player(id);
      if (!p) continue;
      if (b.horse === winner) {
        const pay = this.odds[winner].payout;
        // mode soft : pas de cul sec, le gros outsider paie SOFT_CULSEC × la mise
        if (pay === 'culsec' && this.room.soft) this.outcome[id] = { give: this.room.win(p, b.amount * SOFT_CULSEC), drink: 0, culsec: 0 };
        else if (pay === 'culsec') this.outcome[id] = { give: 0, drink: 0, culsec: this.room.winCulSec(p) };
        else this.outcome[id] = { give: this.room.win(p, b.amount * pay), drink: 0, culsec: 0 };
        this.room.fx(p, 'win');
      } else {
        // mauvais cheval : on perd sa mise de 1 (1 gorgée en mode alcool) ; le pari de la maison, lui, ne coûte rien
        this.outcome[id] = { give: 0, drink: this.auto.has(id) ? 0 : this.room.loseBet(p, b.amount, 1), culsec: 0 };
        this.room.fx(p, 'lose');
      }
    }
    this.phase = 'result';
    this.room.after(6000, () => this.room.distribute(() => (this.round < this.rounds ? this.nextRace() : this.room.gameDone())), true);
  }

  hostView() {
    const bets = [...this.bets].map(([pid, b]) => ({ pid, ...b }));
    return {
      phase: this.phase, round: this.round, rounds: this.rounds, odds: this.odds, bets, locked: [...this.locked], fixed: !this.room.soft,
      race: this.phase === 'bet' ? null : this.race,
      raceElapsed: this.phase === 'race' ? Date.now() - this.raceStartedAt : null,
      outcome: this.phase === 'result' ? this.outcome : null,
    };
  }

  playerView(p: Player) {
    return {
      phase: this.phase, round: this.round, rounds: this.rounds, odds: this.odds.map((o) => o.payout), probs: this.odds.map((o) => o.p),
      bet: this.bets.get(p.id) ?? null, locked: this.locked.has(p.id), fixed: !this.room.soft,
      winner: this.phase === 'result' ? this.race!.order[0] : null,
      podium: this.phase === 'result' ? this.race!.order.slice(0, 3) : null,
      outcome: this.phase === 'result' ? this.outcome[p.id] ?? null : null,
    };
  }
}
