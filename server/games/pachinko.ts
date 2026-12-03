import { PACHI, PODIUM_SIPS, shotDuration, simulateShot, type Shot } from '../../shared/pachinko.ts';
import { rand, shuffle } from '../util.ts';
import { type Game, type Player, type Room } from './game.ts';

interface LiveShot extends Shot { at: number; landAt: number }
interface Result { score: number; rank: number; give: number }

/**
 * Pachinko : chacun son tour, 10 billes. Dès que le joueur touche sa molette, une bille part
 * toutes les 1,5 s. La puissance réelle ondule et tremble autour de la molette : il faut corriger sans cesse.
 * Fin de manche : le meilleur score distribue 3 gorgées (PODIUM_SIPS).
 */
export class PachinkoGame implements Game {
  id = 'pachinko' as const;
  phase: 'turn' | 'result' = 'turn';
  round = 0;
  order: string[] = [];
  turnIdx = -1;
  activeId: string | null = null;
  started = false;
  power = 0.5;
  shots: LiveShot[] = [];
  turnStart = 0;
  scores: Record<string, number> = {};
  results: Record<string, Result> = {};
  private fireTimer: NodeJS.Timeout | null = null;
  private ph = [0, 0];

  constructor(private room: Room, private rounds: number) {}

  start() {
    this.nextRound();
  }

  private alive() {
    return this.room.game === this;
  }

  private nextRound() {
    this.round++;
    this.phase = 'turn';
    this.order = shuffle(this.room.active.map((p) => p.id));
    this.turnIdx = -1;
    this.scores = {};
    this.results = {};
    this.nextTurn();
  }

  private nextTurn() {
    this.stopFiring();
    this.turnIdx++;
    while (this.turnIdx < this.order.length && !this.room.player(this.order[this.turnIdx])?.connected) this.turnIdx++;
    if (this.turnIdx >= this.order.length) return this.endRound();
    this.activeId = this.order[this.turnIdx];
    this.started = false;
    this.shots = [];
    this.power = 0.5;
    this.turnStart = 0;
    this.ph = [rand() * Math.PI * 2, rand() * Math.PI * 2];
    const p = this.room.player(this.activeId);
    this.room.fx(p, 'buzz', { pattern: [80, 60, 80] });
    // le joueur a 25 s pour toucher sa molette, sinon la maison lance pour lui
    this.room.after(25000, () => this.begin(), true);
  }

  action(p: Player, type: string, data: any) {
    if (this.phase !== 'turn' || p.id !== this.activeId) return;
    if (type === 'pachi:power') {
      this.power = Math.max(0, Math.min(1, Number(data.p) || 0));
      this.room.hostLive({ game: 'pachinko', power: this.power });
      if (!this.started) {
        this.begin();
        return; // → diffusion de l'état
      }
      return false;
    }
    if (type === 'pachi:start') this.begin();
  }

  onDisconnect(p: Player) {
    if (p.id === this.activeId && !this.started && this.phase === 'turn') {
      this.begin();
      this.room.sync();
    }
  }

  private begin() {
    if (this.started || this.phase !== 'turn') return;
    this.started = true;
    this.room.clearTimer();
    this.turnStart = Date.now();
    this.fire();
  }

  /** Puissance réelle : la molette + une ondulation lente + un tremblement + un peu de hasard. */
  private effectivePower() {
    const t = (Date.now() - this.turnStart) / 1000;
    const wobble = 0.06 * Math.sin((t * Math.PI * 2) / 2.1 + this.ph[0]) + 0.035 * Math.sin((t * Math.PI * 2) / 0.77 + this.ph[1]);
    return Math.max(0, Math.min(1, this.power + wobble + (rand() - 0.5) * 0.06));
  }

  private fire() {
    if (!this.alive() || this.phase !== 'turn') return;
    const shot = simulateShot(this.effectivePower(), rand);
    const at = Date.now() - this.turnStart;
    this.shots.push({ ...shot, at, landAt: at + shotDuration(shot) });
    const p = this.room.player(this.activeId!);
    this.room.fx(p, 'buzz', { pattern: [25] });
    if (this.shots.length < PACHI.balls) {
      this.fireTimer = setTimeout(() => {
        this.fire();
        this.room.sync();
      }, PACHI.interval);
    } else {
      const lastLand = Math.max(...this.shots.map((s) => s.landAt));
      const id = this.activeId!;
      this.fireTimer = setTimeout(() => {
        if (!this.alive()) return;
        this.scores[id] = this.shots.reduce((s, x) => s + x.points, 0);
        this.room.after(2500, () => this.nextTurn());
        this.room.sync();
      }, Math.max(0, lastLand - at) + 600);
    }
  }

  private stopFiring() {
    if (this.fireTimer) clearTimeout(this.fireTimer);
    this.fireTimer = null;
  }

  private endRound() {
    this.stopFiring();
    this.activeId = null;
    this.phase = 'result';
    const ids = Object.keys(this.scores).sort((a, b) => this.scores[b] - this.scores[a]);
    const podium: string[] = [];
    ids.forEach((id, i) => {
      // ex aequo = même place
      const rank = i > 0 && this.scores[id] === this.scores[ids[i - 1]] ? this.results[ids[i - 1]].rank : i;
      const p = this.room.player(id);
      if (p) p.stats.pachinkoBest = Math.max(p.stats.pachinkoBest, this.scores[id]);
      let give = 0;
      if (p && rank < PODIUM_SIPS.length && this.scores[id] > 0) {
        give = this.room.win(p, PODIUM_SIPS[rank]);
        podium.push(`${['🥇', '🥈', '🥉'][rank]} ${p.name}`);
        this.room.fx(p, 'win');
      }
      this.results[id] = { score: this.scores[id], rank, give };
    });
    if (podium.length) this.room.toast(`🔮 Podium : ${podium.join(' · ')}`);
    this.room.after(7000, () => this.room.distribute(() => (this.round < this.rounds ? this.nextRound() : this.room.gameDone())), true);
  }

  hostView() {
    return {
      phase: this.phase, round: this.round, rounds: this.rounds, order: this.order, activeId: this.activeId,
      started: this.started, balls: PACHI.balls, power: this.power,
      shots: this.shots.map((s) => ({ path: s.path, at: s.at, landAt: s.landAt, points: s.points, end: s.end, power: Math.round(s.power * 1000) / 1000 })),
      elapsed: this.started ? Date.now() - this.turnStart : null,
      scores: this.scores, results: this.phase === 'result' ? this.results : null,
    };
  }

  playerView(p: Player) {
    const isActive = p.id === this.activeId;
    const pos = this.order.indexOf(p.id);
    return {
      phase: this.phase, round: this.round, rounds: this.rounds, isActive, activeId: this.activeId,
      started: this.started, balls: PACHI.balls, fired: isActive ? this.shots.length : 0,
      shots: isActive ? this.shots.map((s) => ({ landAt: s.landAt, points: s.points, end: s.end.kind })) : [],
      elapsed: isActive && this.started ? Date.now() - this.turnStart : null,
      myScore: this.scores[p.id] ?? null, played: p.id in this.scores,
      waitCount: pos > this.turnIdx ? pos - this.turnIdx : 0,
      scores: this.scores, result: this.phase === 'result' ? this.results[p.id] ?? null : null,
    };
  }
}
