import { BILLS, BOTTLES, CUSTOMERS, QUICK_ARRIVE_MS, QUICK_PLAY_MS, QUICK_PRIZE, QUICK_THINK_MS, billsTotal, layersFor } from '../../shared/quick.ts';
import { pick, randInt } from '../util.ts';
import { type Game, type Player, type Room } from './game.ts';

/**
 * Jeux de rapidité : une présentation (le croupier apporte la somme / un client commande),
 * puis tout le monde joue sur son téléphone en même temps. Le serveur valide chaque geste ;
 * le premier qui réussit gagne QUICK_PRIZE, les autres rien.
 */
abstract class QuickGame<T> implements Game {
  abstract id: 'guichet' | 'bar';
  phase: 'show' | 'play' | 'result' = 'show';
  round = 0;
  target!: T;
  progress: Record<string, number> = {};
  winner: string | null = null;
  winMs = 0;
  playStartedAt = 0;
  wins: Record<string, number> = {};
  extra: Record<string, any> = {};

  constructor(protected room: Room, protected rounds: number) {}

  protected abstract makeTarget(): T;
  /** Applique un geste du joueur ; renvoie sa progression et s'il a terminé, ou null si l'action est ignorée. */
  protected abstract apply(p: Player, type: string, data: any): { progress: number; done: boolean } | null;
  protected abstract reset(): void;

  start() {
    this.next();
  }

  private next() {
    this.round++;
    this.phase = 'show';
    this.target = this.makeTarget();
    this.progress = {};
    this.winner = null;
    this.winMs = 0;
    this.reset();
    // arrivée, puis réflexion de 2 à 4 s au hasard : personne ne peut anticiper l'annonce
    const [a, b] = QUICK_THINK_MS;
    this.room.after(QUICK_ARRIVE_MS[this.id] + a + Math.round(Math.random() * (b - a)), () => this.play());
  }

  private play() {
    this.phase = 'play';
    this.playStartedAt = Date.now();
    this.room.players.forEach((p) => this.room.fx(p, 'buzz', { pattern: [60, 40, 60] }));
    this.room.after(QUICK_PLAY_MS[this.id], () => this.end(null));
  }

  action(p: Player, type: string, data: any) {
    if (this.phase !== 'play' || this.winner) return;
    const r = this.apply(p, type, data);
    if (!r) return false;
    this.progress[p.id] = r.progress;
    this.room.hostLive({ game: this.id, pid: p.id, progress: r.progress });
    if (r.done) {
      this.end(p);
      return; // → diffusion complète
    }
    return false;
  }

  private end(w: Player | null) {
    if (this.phase !== 'play') return;
    this.phase = 'result';
    if (w) {
      this.winner = w.id;
      this.winMs = Date.now() - this.playStartedAt;
      this.wins[w.id] = (this.wins[w.id] ?? 0) + this.room.win(w, QUICK_PRIZE);
      this.room.fx(w, 'win');
      this.room.toast(`⚡ ${w.name} gagne en ${(this.winMs / 1000).toFixed(1)} s : ${this.room.soft ? `+${QUICK_PRIZE} jeton${QUICK_PRIZE > 1 ? 's' : ''}` : `${QUICK_PRIZE} gorgée${QUICK_PRIZE > 1 ? 's' : ''} à distribuer`}`);
    } else this.room.toast('⏱️ Personne n’a réussi à temps !');
    this.room.after(4800, () => (this.round < this.rounds ? this.next() : this.room.distribute(() => this.room.gameDone())), true);
  }

  hostView() {
    return {
      phase: this.phase, round: this.round, rounds: this.rounds, target: this.target, progress: this.progress,
      winner: this.winner, winMs: this.winMs, playMs: QUICK_PLAY_MS[this.id],
      playElapsed: this.phase === 'play' ? Date.now() - this.playStartedAt : null, wins: this.wins, ...this.extra,
    };
  }

  playerView(p: Player) {
    return {
      // l'objectif n'est envoyé aux téléphones qu'au moment où le jeu démarre
      phase: this.phase, round: this.round, rounds: this.rounds, target: this.phase === 'show' ? null : this.target, mine: this.progress[p.id] ?? 0,
      winner: this.winner, winMs: this.winMs, iWon: this.winner === p.id, ...this.extra,
    };
  }
}

/** Le Guichet : le croupier annonce un montant, il faut le composer avec des liasses de billets. */
export class GuichetGame extends QuickGame<number> {
  id = 'guichet' as const;
  protected makeTarget() {
    // un montant qui demande plusieurs billets différents
    let n = 0;
    do n = 12 + randInt(88);
    while (n % 10 === 0 || n % 5 === 0);
    return n;
  }
  protected reset() {}
  protected apply(_p: Player, type: string, data: any) {
    if (type !== 'cash:set' || !Array.isArray(data.bills) || data.bills.length > 40) return null;
    const bills = data.bills.map(Number);
    if (!bills.every((b: number) => BILLS.includes(b))) return null;
    const sum = billsTotal(bills);
    return { progress: sum, done: sum === this.target };
  }
}

/** Le Bar : un client commande un cocktail en couches ; il faut verser les bouteilles dans le bon ordre. */
export class BarGame extends QuickGame<string[]> {
  id = 'bar' as const;
  protected makeTarget() {
    const n = layersFor(this.round);
    const layers: string[] = [];
    while (layers.length < n) {
      const b = pick(BOTTLES).id;
      if (b !== layers[layers.length - 1]) layers.push(b);
    }
    this.extra = { customer: pick(CUSTOMERS), look: randInt(1000) };
    return layers;
  }
  protected reset() {}
  /**
   * Le téléphone envoie tout son verre (couches du bas vers le haut) : la recette n'est connue que de la TV,
   * c'est le serveur qui dit si la dernière couche est bonne. Mauvaise couche → le verre est à refaire.
   */
  protected apply(p: Player, type: string, data: any) {
    if (type !== 'bar:set' || !Array.isArray(data.layers) || data.layers.length > this.target.length) return null;
    const layers: string[] = data.layers.map(String);
    if (!layers.every((id) => BOTTLES.some((b) => b.id === id))) return null;
    const ok = layers.every((id, k) => id === this.target[k]);
    this.room.fx(p, 'bar', { ok, n: layers.length });
    return { progress: ok ? layers.length : 0, done: ok && layers.length === this.target.length };
  }
  /** Le téléphone ne reçoit que le nombre de couches (la commande se lit sur la TV), sauf au résultat. */
  playerView(p: Player) {
    const v = super.playerView(p);
    return { ...v, target: this.phase === 'result' ? this.target : null, layers: this.target.length };
  }
}
