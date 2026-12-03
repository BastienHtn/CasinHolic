import { JACKPOT_GAIN, PAIR_GAIN, SYMBOLS, SYMBOL_IDS, TRIPLE_GAIN, type SymbolId } from '../../shared/game-data.ts';
import { randInt, shuffle, weighted } from '../util.ts';
import type { Game, Player, Room } from './game.ts';

interface SpinResult {
  reels: SymbolId[];
  tease: boolean;
  label: string;
  kind: 'jackpot' | 'triple' | 'pair' | 'beer' | 'skull' | 'nothing';
  gain: number; // ajouté à la cagnotte
  drink: number; // bu immédiatement
  culsec?: boolean; // 💀💀💀 en mode alcool : cul sec
  stolenFrom?: string;
}

export class SlotsGame implements Game {
  id = 'slots' as const;
  phase: 'turn' | 'spin' | 'result' | 'double' | 'doubleResult' | 'final' = 'turn';
  order: string[] = [];
  turn = 0;
  cagnotte: Record<string, number> = {};
  startChips: Record<string, number> = {};
  votes = new Map<string, 'win' | 'lose'>();
  /** Pronos sans enjeu (série de 3 plus atteignable) : affichés, mais ne comptent pas. */
  freeVotes = new Set<string>();
  last: SpinResult | null = null;
  spinMs = 0;
  spinStartedAt = 0;
  doubleOffered = false;
  coin: 0 | 1 | null = null; // 1 = doublé
  voteResults: Record<string, boolean> = {};
  /** Bons pronostics d'affilée (3 = 1 gorgée à distribuer). */
  streak: Record<string, number> = {};
  streakBonus: string[] = [];

  constructor(private room: Room, private rounds: number) {}

  get totalTurns() {
    return this.order.length * this.rounds;
  }
  get activeId() {
    return this.order[this.turn % this.order.length];
  }

  start() {
    this.order = shuffle(this.room.active.map((p) => p.id));
    // mode soft : la cagnotte de chacun démarre à son total de jetons de la soirée → le « leader » de la
    // machine à sous est le 1er du classement général, et le 777 lui vole la moitié de son total.
    this.order.forEach((id) => {
      const p = this.room.player(id);
      this.startChips[id] = this.room.soft && p ? p.chips : 0;
      this.cagnotte[id] = this.startChips[id];
    });
    this.turn = -1;
    this.nextTurn();
  }

  private nextTurn() {
    this.turn++;
    if (this.turn >= this.totalTurns) return this.finale();
    const p = this.room.player(this.activeId);
    if (!p) return this.nextTurn();
    this.phase = 'turn';
    this.votes.clear();
    this.freeVotes.clear();
    this.voteResults = {};
    this.streakBonus = [];
    this.last = null;
    this.coin = null;
    this.doubleOffered = false;
    this.room.fx(p, 'buzz', { pattern: [100, 60, 100] });
    // Le levier reste bloqué tant que les autres n'ont pas parié (il gagne / il perd).
    // Filet de sécurité : au bout de 40 s on tire quand même (l'hôte peut aussi passer avec ⏩).
    if (!p.connected) this.room.after(1500, () => this.pull(), true);
    else if (this.allVoted()) this.room.after(20000, () => this.pull(), true);
    else this.room.after(40000, () => this.pull(), true);
  }

  /**
   * Les pronos ne servent qu'à la série de 3 bons d'affilée : un joueur ne parie que s'il peut encore
   * la compléter (série en cours + tirages des autres restants, celui-ci compris, ≥ 3). Sinon, pas de vote
   * pour lui et le levier ne l'attend pas (ex. partie de moins de 4 tirages : personne ne parie).
   */
  canPredict(id: string) {
    return id !== this.activeId && this.canReach(id);
  }
  /** Tout le monde (sauf le tireur) peut parier ; sans série atteignable, le pari est « pour le fun », sans enjeu. */
  canVote(id: string) {
    return id !== this.activeId && this.room.active.some((x) => x.id === id);
  }
  /** Série de 3 encore atteignable (sans tenir compte de qui tire maintenant). Ne fait que décroître. */
  private canReach(id: string) {
    let left = 0;
    for (let t = Math.max(0, this.turn); t < this.totalTurns && (this.streak[id] ?? 0) + left < 3; t++) if (this.order[t % this.order.length] !== id) left++;
    return (this.streak[id] ?? 0) + left >= 3;
  }
  /** Joueurs qui peuvent parier sur le tirage en cours. */
  voters() {
    return this.room.active.filter((x) => this.canPredict(x.id)).map((x) => x.id);
  }
  /** Joueurs qui doivent encore parier sur le tirage en cours (le levier reste bloqué pour eux seuls). */
  waitingVotes() {
    return this.voters().filter((id) => !this.votes.has(id));
  }
  allVoted() {
    return this.waitingVotes().length === 0;
  }

  action(p: Player, type: string, data: any) {
    if (type === 'slots:vote' && this.phase === 'turn' && this.canVote(p.id) && (data.vote === 'win' || data.vote === 'lose')) {
      const first = !this.votes.has(p.id);
      const staked = this.canPredict(p.id);
      this.votes.set(p.id, data.vote);
      if (!staked) this.freeVotes.add(p.id);
      // tout le monde a parié : le levier se débloque, le joueur a 15 s pour tirer
      if (first && staked && this.allVoted()) {
        const act = this.room.player(this.activeId);
        this.room.fx(act, 'buzz', { pattern: [60, 40, 60] });
        this.room.after(act?.connected ? 20000 : 1500, () => this.pull(), true);
      }
    }
    if (type === 'slots:pull' && this.phase === 'turn' && p.id === this.activeId && this.allVoted()) this.pull();
    if (type === 'slots:double' && this.phase === 'result' && this.doubleOffered && p.id === this.activeId) {
      if (data.choice) this.doDouble();
      else this.endTurn(800);
    }
  }

  /**
   * Gains et pénalités après intensité, en gardant l'ordre de rareté : l'arrondi (ex. Apéro ×0,5) ne doit jamais
   * mettre une paire au niveau d'un triple, ni 3 🍺 au niveau de 2 🍺. Chaque palier vaut au moins 1 de plus que le précédent.
   */
  private payTable() {
    const gain: Record<string, number> = {};
    let prev = 0;
    for (const [k, n] of [['pair', PAIR_GAIN], ...Object.entries(TRIPLE_GAIN), ['jackpot', JACKPOT_GAIN]] as [string, number][])
      prev = gain[k] = Math.max(prev + 1, this.room.scale(n, true));
    // 🍺 : soft = 1 jeton par bière ; alcool = 2 🍺 → 1 gorgée, 3 🍺 → 2 gorgées
    const beer2 = this.room.soft ? 2 : this.room.scale(1);
    const beer3 = this.room.soft ? 3 : Math.max(beer2 + 1, this.room.scale(2));
    return { gain, beer2, beer3 };
  }

  private roll(p: Player): SpinResult {
    const pay = this.payTable();
    const reels = [0, 1, 2].map(() => weighted(SYMBOL_IDS, (s) => SYMBOLS[s].weight));
    const [a, b, c] = reels;
    const beers = reels.filter((s) => s === 'beer').length;
    const r: SpinResult = { reels, tease: a === b, label: 'Rien du tout…', kind: 'nothing', gain: 0, drink: 0 };
    if (a === b && b === c) {
      if (a === 'seven') {
        r.kind = 'jackpot';
        const leader = this.order.filter((id) => id !== p.id).sort((x, y) => this.cagnotte[y] - this.cagnotte[x])[0];
        if (leader && this.cagnotte[leader] > 0) {
          const steal = Math.ceil(this.cagnotte[leader] / 2);
          this.cagnotte[leader] -= steal;
          r.gain = steal;
          r.stolenFrom = leader;
          p.stats.stolen += steal;
          r.label = `JACKPOT ! ${p.name} vole ${steal} ${this.room.soft ? 'jetons' : 'gorgées'} à ${this.room.player(leader)?.name}${this.room.soft ? ', 1er du classement' : ''}`;
        } else {
          r.gain = pay.gain.jackpot;
          r.label = `JACKPOT ! +${r.gain} dans la cagnotte`;
        }
      } else if (a === 'skull') {
        r.kind = 'skull';
        if (this.room.soft) {
          // soft : la moitié de la cagnotte part (cagnotte vide = -1)
          const half = Math.ceil(Math.max(0, this.cagnotte[p.id]) / 2);
          this.cagnotte[p.id] -= half;
          r.drink = half ? 0 : 1;
          r.label = half ? `TRIPLE CRÂNE ! ${p.name} perd la moitié de sa cagnotte (${half})` : `TRIPLE CRÂNE ! Cagnotte vide… −1 quand même pour ${p.name}`;
        } else {
          // mode alcool : cul sec, et c'est tout (la cagnotte reste)
          r.culsec = true;
          r.label = `TRIPLE CRÂNE ! ${p.name} boit un CUL SEC 🥃`;
        }
      } else if (a === 'beer') {
        r.kind = 'beer';
        r.drink = pay.beer3;
        r.label = `TOURNÉE PERSO ! ${p.name} boit ${r.drink}`;
      } else {
        r.kind = 'triple';
        r.gain = pay.gain[a];
        r.label = `TRIPLE ${SYMBOLS[a].glyph} ! +${r.gain} dans la cagnotte`;
      }
    } else {
      const pair = (a === b && a) || (b === c && b) || (a === c && a);
      if (pair && pair !== 'beer' && pair !== 'skull') {
        r.kind = 'pair';
        r.gain = pay.gain.pair;
        r.label = `Paire de ${SYMBOLS[pair].glyph} : +${r.gain}`;
      }
      // mode alcool : 2 🍺 = 1 gorgée (une seule 🍺 ne coûte rien) ; soft : 1 jeton par 🍺
      if (this.room.soft ? beers : beers >= 2) {
        r.drink = this.room.soft ? beers : pay.beer2;
        r.label = (r.kind === 'pair' ? r.label + ' — mais ' : '') + `${beers}× 🍺 : ${p.name} ${this.room.soft ? `perd ${r.drink} jeton${r.drink > 1 ? 's' : ''}` : `boit ${r.drink}`}`;
        if (r.kind === 'nothing') r.kind = 'beer';
      }
    }
    return r;
  }

  private pull() {
    if (this.phase !== 'turn') return;
    const p = this.room.player(this.activeId)!;
    this.room.stake(p, 1);
    this.last = this.roll(p);
    this.spinMs = this.last.tease ? 5600 : 3400;
    this.spinStartedAt = Date.now();
    this.phase = 'spin';
    this.room.after(this.spinMs + 500, () => this.reveal());
  }

  private reveal() {
    const p = this.room.player(this.activeId)!;
    const r = this.last!;
    this.cagnotte[p.id] += r.gain;
    if (r.gain) p.stats.wins++;
    p.stats.bestGain = Math.max(p.stats.bestGain, r.gain);
    if (r.drink) this.drink(p, r.drink);
    if (r.culsec) {
      p.culSecToDrink++;
      p.stats.culsecReceived++;
    }
    const won = r.gain > 0;
    for (const [vid, v] of this.votes) {
      const ok = (v === 'win') === won;
      this.voteResults[vid] = ok;
      const voter = this.room.player(vid);
      if (this.freeVotes.has(vid)) {
        // pari sans enjeu : juste pour l'honneur, ni pénalité ni série
        this.room.fx(voter, ok ? 'win' : 'lose');
        continue;
      }
      // mauvais pronostic : 1 jeton en soft, rien à boire en mode alcool
      if (!ok && voter && this.room.soft) this.drink(voter, this.room.scale(1));
      // 3 bons pronostics d'affilée : 1 gorgée à distribuer (dans la cagnotte)
      this.streak[vid] = ok ? (this.streak[vid] ?? 0) + 1 : 0;
      if (this.streak[vid] >= 3 && voter) {
        this.streak[vid] = 0;
        this.cagnotte[vid] = (this.cagnotte[vid] ?? 0) + 1;
        this.streakBonus.push(vid);
        this.room.toast(`🔮 ${voter.name} : 3 bons pronos d’affilée ! +1 gorgée à distribuer`);
      }
      this.room.fx(voter, ok ? 'win' : 'lose');
    }
    this.room.fx(p, won ? 'win' : r.drink || r.culsec ? 'lose' : 'neutral');
    this.phase = 'result';
    this.doubleOffered = won && r.kind !== 'jackpot' && p.connected;
    if (this.doubleOffered) this.room.after(12000, () => this.endTurn(0), true);
    else this.endTurn(r.kind === 'jackpot' || r.kind === 'skull' ? 4500 : 2800);
  }

  private doDouble() {
    this.phase = 'double';
    this.coin = randInt(2) as 0 | 1;
    this.room.after(3200, () => {
      const p = this.room.player(this.activeId)!;
      const g = this.last!.gain;
      if (this.coin) {
        this.cagnotte[p.id] += g;
        this.room.toast(`🎲 Quitte ou double gagné ! ${p.name} double son gain : +${g}`);
      } else {
        if (this.room.soft) this.cagnotte[p.id] -= g;
        else {
          this.cagnotte[p.id] = Math.max(0, this.cagnotte[p.id] - g);
          this.room.drinkRaw(p, g);
        }
        this.room.toast(this.room.soft ? `🎲 Raté ! ${p.name} perd ses ${g} jeton${g > 1 ? 's' : ''}` : `🎲 Raté ! ${p.name} perd son gain et boit ${g} gorgée${g > 1 ? 's' : ''}`);
      }
      this.room.fx(p, this.coin ? 'win' : 'lose');
      this.phase = 'doubleResult';
      this.endTurn(3800); // la TV ramasse la pièce et montre le résultat
    });
  }

  private endTurn(ms: number) {
    if (ms <= 0) return this.nextTurn();
    this.room.after(ms, () => this.nextTurn(), true);
  }

  /** Le joueur « boit » : en soft, ses jetons partent de sa cagnotte (qui contient tout son total). */
  private drink(p: Player, n: number) {
    if (this.room.soft) this.cagnotte[p.id] = (this.cagnotte[p.id] ?? 0) - n;
    else this.room.drinkRaw(p, n);
  }

  private finale() {
    this.phase = 'final';
    if (this.room.soft) {
      for (const id of this.order) {
        const p = this.room.player(id);
        if (!p) continue;
        p.chips = this.startChips[id];
        this.room.chipsDelta(p, this.cagnotte[id] - this.startChips[id]);
      }
      return this.room.gameDone();
    }
    for (const id of this.order) {
      const p = this.room.player(id);
      if (p) p.toGive += this.cagnotte[id];
    }
    this.room.distribute(() => this.room.gameDone(), { secret: true, title: 'La Grande Distribution' });
  }

  onDisconnect(p: Player) {
    if (this.phase === 'turn' && p.id === this.activeId) this.room.after(1500, () => this.pull());
  }

  hostView() {
    const showReels = this.phase !== 'turn';
    const revealed = this.phase !== 'turn' && this.phase !== 'spin';
    return {
      phase: this.phase, order: this.order, turn: this.turn, totalTurns: this.totalTurns, rounds: this.rounds,
      round: Math.floor(this.turn / Math.max(1, this.order.length)) + 1,
      active: this.activeId, cagnotte: this.cagnotte,
      votes: Object.fromEntries(this.votes), voteResults: this.voteResults, freeVotes: [...this.freeVotes],
      waitingVotes: this.phase === 'turn' ? this.waitingVotes() : [],
      voters: this.phase === 'turn' ? this.voters() : [],
      // plus personne ne pourra parier jusqu'à la fin (les pronos ne peuvent que se fermer)
      betsClosed: this.phase === 'final' || !this.room.active.some((x) => this.canReach(x.id)),
      reels: showReels ? this.last?.reels : null, tease: showReels ? this.last?.tease : false,
      spinMs: this.spinMs, spinElapsed: this.phase === 'spin' ? Date.now() - this.spinStartedAt : null,
      result: revealed && this.last ? { label: this.last.label, kind: this.last.kind, gain: this.last.gain, drink: this.last.drink, culsec: !!this.last.culsec, stolenFrom: this.last.stolenFrom } : null,
      streak: this.streak, streakBonus: revealed ? this.streakBonus : [],
      doubleOffered: this.doubleOffered, coin: this.phase === 'double' || this.phase === 'doubleResult' ? this.coin : null,
    };
  }

  playerView(p: Player) {
    const v = this.hostView();
    return {
      phase: v.phase, active: v.active, isActive: p.id === v.active, round: v.round, rounds: this.rounds,
      turn: v.turn, totalTurns: v.totalTurns, myCagnotte: this.cagnotte[p.id] ?? 0,
      myVote: this.votes.get(p.id) ?? null, voteOk: this.voteResults[p.id] ?? null,
      myStreak: this.streak[p.id] ?? 0, streakBonus: v.streakBonus.includes(p.id), canVote: this.phase === 'turn' && this.canVote(p.id), voteStake: this.canPredict(p.id), voteFree: this.freeVotes.has(p.id),
      waitingVotes: v.waitingVotes.length, canPull: v.waitingVotes.length === 0,
      result: v.result, doubleOffered: v.doubleOffered,
      coin: this.phase === 'doubleResult' ? this.coin : null,
      ranking: [...this.order].sort((a, b) => this.cagnotte[b] - this.cagnotte[a]).map((id) => ({ id, c: this.cagnotte[id] })),
    };
  }
}
