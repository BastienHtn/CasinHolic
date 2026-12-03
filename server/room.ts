import type { Server } from 'socket.io';
import { COLORS, DEFAULT_ROUNDS, EVENTS, GAME_INFO, INTENSITIES, RECEIVE_CAP, SOFT_CULSEC, SOFT_START, type EventId, type GameId } from '../shared/game-data.ts';
import { pick, randInt, shuffle, token } from './util.ts';
import { AVATAR_IDS, isAvatarId } from '../shared/avatars.ts';
import { isDreamTeamAvatar } from './dreamteam.ts';
import { softText } from '../shared/soft-text.ts';
import type { Game } from './games/game.ts';
import { RouletteGame } from './games/roulette.ts';
import { SlotsGame } from './games/slots.ts';
import { BouchonGame } from './games/bouchon.ts';
import { CourseGame } from './games/course.ts';
import { BlackjackGame } from './games/blackjack.ts';
import { SicBoGame } from './games/sicbo.ts';
import { PachinkoGame } from './games/pachinko.ts';
import { BarGame, GuichetGame } from './games/quick.ts';

export interface Stats {
  staked: number; drunk: number; given: number; received: number; culsecReceived: number; culsecGiven: number; bestGain: number; wins: number;
  /** mode soft : jetons gagnés / perdus, bilan par jeu, vols à la machine à sous, meilleur score au pachinko */
  gained: number; lost: number; byGame: Partial<Record<GameId, number>>; stolen: number; pachinkoBest: number;
}

export interface Player {
  id: string;
  token: string;
  name: string;
  avatar: string;
  color: string;
  socketId: string | null;
  connected: boolean;
  toDrink: number;
  culSecToDrink: number;
  toGive: number;
  culSecToGive: number;
  shield: number;
  immune: number; // nombre de distributions restantes où le joueur est intouchable (Patron)
  /** mode soft : solde de jetons */
  chips: number;
  stats: Stats;
}

type Mode = 'lobby' | 'intro' | 'game' | 'distribution' | 'tableEnd' | 'event' | 'final';

interface Giver { id: string; sips: number; culsec: number; alloc: Record<string, number>; culsecAlloc: Record<string, number>; done: boolean }
interface Distribution {
  title: string;
  secret: boolean;
  phase: 'choose' | 'reveal' | 'summary';
  givers: Giver[];
  revealIndex: number;
  flows: { from: string; to: string; sips: number; culsec: number; absorbed: number }[];
  pigeon?: { id: string; sips: number };
  onDone: () => void;
}

const newStats = (): Stats => ({ staked: 0, drunk: 0, given: 0, received: 0, culsecReceived: 0, culsecGiven: 0, bestGain: 0, wins: 0, gained: 0, lost: 0, byGame: {}, stolen: 0, pachinkoBest: 0 });

export class Room {
  code: string;
  hostToken = token();
  hostSocketId: string | null = null;
  players: Player[] = [];
  mode: Mode = 'lobby';
  settings = {
    intensity: 'soiree' as (typeof INTENSITIES)[number]['id'],
    // ordre de la soirée par défaut (le Bouchon juste avant la machine à sous, qui ferme toujours)
    tables: [
      { game: 'guichet' as GameId, rounds: DEFAULT_ROUNDS.guichet, enabled: true },
      { game: 'roulette' as GameId, rounds: DEFAULT_ROUNDS.roulette, enabled: true },
      { game: 'pachinko' as GameId, rounds: DEFAULT_ROUNDS.pachinko, enabled: true },
      { game: 'bar' as GameId, rounds: DEFAULT_ROUNDS.bar, enabled: true },
      { game: 'blackjack' as GameId, rounds: DEFAULT_ROUNDS.blackjack, enabled: true },
      { game: 'course' as GameId, rounds: DEFAULT_ROUNDS.course, enabled: true },
      { game: 'sicbo' as GameId, rounds: DEFAULT_ROUNDS.sicbo, enabled: true },
      { game: 'bouchon' as GameId, rounds: DEFAULT_ROUNDS.bouchon, enabled: true },
      { game: 'slots' as GameId, rounds: DEFAULT_ROUNDS.slots, enabled: true },
    ],
    events: true,
    /** mode soft : pas d'alcool, des jetons ; classement au total de jetons */
    soft: false,
  };
  plan: { game: GameId; rounds: number }[] = [];
  tableIndex = -1;
  game: Game | null = null;
  gainMult = 1;
  nextGainMult = 1;
  dist: Distribution | null = null;
  event: { id: EventId; target?: string } | null = null;
  endsAt = 0;
  private timer: NodeJS.Timeout | null = null;
  private timerFn: (() => void) | null = null;
  private timerSkippable = false;
  lastActivity = Date.now();
  /** Joueurs prêts pendant l'explication des règles (le jeu démarre quand tout le monde l'est). */
  ready = new Set<string>();
  /** Photos d'avatar (JPEG) servies par /avatar/:code/:id */
  photos = new Map<string, { buf: Buffer; v: number }>();

  constructor(code: string, private io: Server) {
    this.code = code;
  }

  // ------------------------------------------------------------ timers
  after(ms: number, fn: () => void, skippable = false) {
    this.clearTimer();
    this.endsAt = Date.now() + ms;
    this.timerFn = fn;
    this.timerSkippable = skippable;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.timerFn = null;
      this.endsAt = 0;
      fn();
      this.sync();
    }, ms);
  }
  clearTimer() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.timerFn = null;
    this.endsAt = 0;
  }
  skip() {
    if (!this.timerFn || !this.timerSkippable) return;
    const fn = this.timerFn;
    this.clearTimer();
    fn();
    this.sync();
  }

  // ------------------------------------------------------------ joueurs
  get intensity() {
    return INTENSITIES.find((i) => i.id === this.settings.intensity)!.mult;
  }
  get active() {
    return this.players.filter((p) => p.connected);
  }
  player(id: string) {
    return this.players.find((p) => p.id === id);
  }

  addPlayer(name: string, avatar: string, socketId: string): Player {
    const usedColors = new Set(this.players.map((p) => p.color));
    const p: Player = {
      id: token().slice(0, 8),
      token: token(),
      name: name.trim().slice(0, 14) || 'Anonyme',
      avatar: isAvatarId(avatar) || isDreamTeamAvatar(avatar) ? avatar : pick(AVATAR_IDS),
      color: COLORS.find((c) => !usedColors.has(c)) ?? pick(COLORS),
      socketId,
      connected: true,
      toDrink: 0,
      culSecToDrink: 0,
      toGive: 0,
      culSecToGive: 0,
      shield: 0,
      immune: 0,
      chips: 0,
      stats: newStats(),
    };
    this.players.push(p);
    this.toast(`${p.name} s’installe à la table`);
    return p;
  }

  /** Enregistre une photo (data URL JPEG déjà recadrée/réduite par le téléphone). */
  setPhoto(p: Player, dataUrl: unknown) {
    if (typeof dataUrl !== 'string') return false;
    const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!m || m[2].length > 400_000) return false;
    const prev = this.photos.get(p.id);
    const v = (prev?.v ?? 0) + 1;
    this.photos.set(p.id, { buf: Buffer.from(m[2], 'base64'), v });
    p.avatar = `photo:/avatar/${this.code}/${p.id}?v=${v}`;
    return true;
  }

  setAvatar(p: Player, avatar: unknown) {
    if (typeof avatar === 'string' && (isAvatarId(avatar) || isDreamTeamAvatar(avatar))) {
      p.avatar = avatar;
      this.photos.delete(p.id);
    }
  }

  // ------------------------------------------------------------ comptabilité des gorgées
  /** Applique l'intensité (et l'Happy Hour pour les gains). Minimum 1. */
  scale(n: number, gain = false) {
    if (n <= 0) return 0;
    if (this.soft) return Math.round(n);
    return Math.max(1, Math.round(n * this.intensity * (gain ? this.gainMult : 1)));
  }
  get soft() {
    return this.settings.soft;
  }
  /** Mode soft : mouvement de jetons, compté aussi dans le bilan du jeu en cours. */
  chipsDelta(p: Player, n: number) {
    p.chips += n;
    if (n > 0) p.stats.gained += n;
    else p.stats.lost -= n;
    const g = this.game?.id;
    if (g) p.stats.byGame[g] = (p.stats.byGame[g] ?? 0) + n;
  }
  /** Le joueur boit n gorgées « brutes » (mises perdues) → mise à l'échelle. */
  lose(p: Player, n: number) {
    return this.drinkRaw(p, this.scale(n));
  }
  /** Le joueur boit exactement n gorgées (déjà à l'échelle). */
  drinkRaw(p: Player, n: number) {
    if (n <= 0) return 0;
    if (this.soft) {
      this.chipsDelta(p, -n);
      return n;
    }
    p.toDrink += n;
    p.stats.drunk += n;
    return n;
  }
  /** Le joueur gagne n gorgées à distribuer (mise à l'échelle + Happy Hour). */
  win(p: Player, n: number) {
    const s = this.scale(n, true);
    if (this.soft) this.chipsDelta(p, s);
    else p.toGive += s;
    p.stats.wins++;
    p.stats.bestGain = Math.max(p.stats.bestGain, s);
    return s;
  }
  winCulSec(p: Player, n = 1) {
    // (en mode soft les jeux paient SOFT_CULSEC × la mise à la place ; filet de sécurité)
    if (this.soft) return this.win(p, SOFT_CULSEC * n);
    p.culSecToGive += n;
    p.stats.wins++;
    return n;
  }
  /**
   * Mise perdue. En soft : les jetons misés partent. En mode alcool on ne boit PAS sa mise
   * (les gagnants distribuent déjà beaucoup) ; seulement `penalty` gorgée(s) forfaitaire(s)
   * quand la défaite est vraiment méritée (cheval perdant, carte de trop, bouchon qui pète…).
   */
  loseBet(p: Player, n: number, penalty = 0) {
    if (this.soft) return this.lose(p, n);
    return penalty ? this.lose(p, penalty) : 0;
  }
  stake(p: Player, n: number) {
    p.stats.staked += n;
  }

  // ------------------------------------------------------------ déroulé de la soirée
  startSoiree() {
    if (this.mode !== 'lobby' && this.mode !== 'final') return;
    if (this.active.length < 1) return;
    this.plan = this.settings.tables.filter((t) => t.enabled).map((t) => ({ game: t.game, rounds: t.rounds }));
    // mode soft : la machine à sous (seule interaction entre joueurs : vol du leader) ferme toujours la soirée
    if (this.soft) this.plan.sort((a, b) => Number(a.game === 'slots') - Number(b.game === 'slots'));
    if (!this.plan.length) return;
    for (const p of this.players) {
      Object.assign(p, { toDrink: 0, culSecToDrink: 0, toGive: 0, culSecToGive: 0, shield: 0, immune: 0, chips: this.soft ? SOFT_START : 0, stats: newStats() });
    }
    this.tableIndex = -1;
    this.gainMult = this.nextGainMult = 1;
    this.nextTable();
  }

  nextTable() {
    this.tableIndex++;
    this.game = null;
    this.event = null;
    if (this.tableIndex >= this.plan.length) return this.finish();
    this.gainMult = this.nextGainMult;
    this.nextGainMult = 1;
    this.mode = 'intro';
    this.ready.clear();
    // Le jeu démarre dès que tous les joueurs connectés sont prêts ; l'hôte peut forcer avec ⏩.
    // Filet de sécurité : départ automatique au bout de 2 minutes.
    this.after(120_000, () => this.startGame(), true);
  }

  checkReady() {
    if (this.mode !== 'intro') return;
    const act = this.active;
    if (act.length && act.every((p) => this.ready.has(p.id))) {
      this.clearTimer();
      this.startGame();
    }
  }

  private startGame() {
    const t = this.plan[this.tableIndex];
    const ctor = { roulette: RouletteGame, slots: SlotsGame, bouchon: BouchonGame, course: CourseGame, blackjack: BlackjackGame, sicbo: SicBoGame, pachinko: PachinkoGame, guichet: GuichetGame, bar: BarGame }[t.game];
    this.game = new ctor(this, t.rounds);
    this.mode = 'game';
    this.game.start();
  }

  /** Appelé par un jeu quand sa table est terminée. */
  gameDone() {
    this.mode = 'tableEnd';
    const last = this.tableIndex >= this.plan.length - 1;
    this.after(7000, () => {
      if (!last && this.settings.events && !this.soft && randInt(100) < 55) this.triggerEvent();
      else this.nextTable();
    }, true);
  }

  private triggerEvent() {
    const id = pick(Object.keys(EVENTS) as EventId[]);
    this.event = { id };
    const ps = this.active;
    if (id === 'happyhour') this.nextGainMult = 2;
    if (id === 'tournee') ps.forEach((p) => this.lose(p, 1));
    if (id === 'assurance' && ps.length) {
      const t = [...ps].sort((a, b) => b.stats.drunk - a.stats.drunk)[0];
      t.shield += 3;
      this.event.target = t.id;
    }
    if (id === 'vengeance' && ps.length) {
      const t = [...ps].sort((a, b) => a.stats.drunk - b.stats.drunk)[0];
      this.drinkRaw(t, this.scale(3));
      this.event.target = t.id;
    }
    this.mode = 'event';
    this.after(7000, () => this.nextTable(), true);
  }

  private finish() {
    this.mode = 'final';
    this.game = null;
    this.clearTimer();
  }

  backToLobby() {
    this.clearTimer();
    this.mode = 'lobby';
    this.game = null;
    this.dist = null;
    this.event = null;
  }

  // ------------------------------------------------------------ distribution
  /**
   * Lance une phase de distribution pour tous les joueurs qui ont des gorgées/culs secs à donner.
   * secret = chacun répartit en cachette puis révélation un par un (final de la machine à sous).
   */
  distribute(onDone: () => void, opts: { secret?: boolean; title?: string } = {}) {
    if (this.soft) {
      // personne ne donne rien à personne en mode soft
      this.players.forEach((p) => ((p.toGive = 0), (p.culSecToGive = 0)));
      return onDone();
    }
    const givers = this.players
      .filter((p) => p.toGive > 0 || p.culSecToGive > 0)
      .map((p) => ({ id: p.id, sips: p.toGive, culsec: p.culSecToGive, alloc: {}, culsecAlloc: {}, done: !p.connected }));
    if (!givers.length || this.players.length < 2) {
      this.players.forEach((p) => ((p.toGive = 0), (p.culSecToGive = 0)));
      return onDone();
    }
    this.dist = { title: opts.title ?? 'Distribution !', secret: !!opts.secret, phase: 'choose', givers, revealIndex: -1, flows: [], onDone };
    this.mode = 'distribution';
    this.after(opts.secret ? 45000 : 30000, () => this.finalizeDistribution(), true);
  }

  eligibleTargets(giverId: string) {
    const others = this.players.filter((p) => p.id !== giverId);
    const ok = others.filter((p) => p.immune <= 0);
    return ok.length ? ok : others;
  }
  private receivedSoFar(targetId: string) {
    return this.dist!.givers.reduce((s, g) => s + (g.alloc[targetId] ?? 0), 0);
  }
  /** Gorgées max que ce donneur peut encore envoyer à cette cible. */
  capFor(g: Giver, targetId: string) {
    const d = this.dist!;
    if (d.secret) {
      const n = this.eligibleTargets(g.id).length;
      return n <= 1 ? g.sips : Math.ceil(g.sips / 2);
    }
    const cap = Math.max(RECEIVE_CAP, Math.round(RECEIVE_CAP * this.intensity));
    // si tout le monde est plein, on lève le plafond pour ne pas bloquer
    const anyRoom = this.eligibleTargets(g.id).some((t) => this.receivedSoFar(t.id) < cap);
    return anyRoom ? cap - this.receivedSoFar(targetId) + (g.alloc[targetId] ?? 0) : Infinity;
  }
  remaining(g: Giver) {
    return g.sips - Object.values(g.alloc).reduce((a, b) => a + b, 0);
  }
  remainingCulsec(g: Giver) {
    return g.culsec - Object.values(g.culsecAlloc).reduce((a, b) => a + b, 0);
  }

  distAction(p: Player, type: string, data: any) {
    const d = this.dist;
    if (!d || d.phase !== 'choose') return;
    const g = d.givers.find((x) => x.id === p.id);
    if (!g || g.done) return;
    const target = this.eligibleTargets(p.id).find((t) => t.id === data?.target);
    if (type === 'dist:add' && target) {
      const delta = data.delta > 0 ? 1 : -1;
      if (data.culsec) {
        const cur = g.culsecAlloc[target.id] ?? 0;
        if (delta > 0 && this.remainingCulsec(g) <= 0) return;
        if (delta < 0 && cur <= 0) return;
        g.culsecAlloc[target.id] = cur + delta;
      } else {
        const cur = g.alloc[target.id] ?? 0;
        if (delta > 0 && (this.remaining(g) <= 0 || cur + 1 > this.capFor(g, target.id))) return;
        if (delta < 0 && cur <= 0) return;
        g.alloc[target.id] = cur + delta;
      }
    }
    if (type === 'dist:random') this.autoAllocate(g);
    if (type === 'dist:done') {
      this.autoAllocate(g);
      g.done = true;
      if (d.givers.every((x) => x.done)) this.finalizeDistribution();
    }
  }

  private autoAllocate(g: Giver) {
    const targets = this.eligibleTargets(g.id);
    if (!targets.length) return;
    let guard = 500;
    while (this.remaining(g) > 0 && guard-- > 0) {
      const open = targets.filter((t) => (g.alloc[t.id] ?? 0) < this.capFor(g, t.id));
      const t = pick(open.length ? open : targets);
      g.alloc[t.id] = (g.alloc[t.id] ?? 0) + 1;
    }
    while (this.remainingCulsec(g) > 0) {
      const t = pick(targets);
      g.culsecAlloc[t.id] = (g.culsecAlloc[t.id] ?? 0) + 1;
    }
  }

  private applyGiver(g: Giver) {
    const giver = this.player(g.id);
    const ids = new Set([...Object.keys(g.alloc), ...Object.keys(g.culsecAlloc)]);
    for (const id of ids) {
      const r = this.player(id);
      if (!r) continue;
      let sips = g.alloc[id] ?? 0;
      const culsec = g.culsecAlloc[id] ?? 0;
      if (!sips && !culsec) continue;
      const absorbed = Math.min(r.shield, sips);
      r.shield -= absorbed;
      const real = sips - absorbed;
      r.toDrink += real;
      r.stats.drunk += real;
      r.stats.received += real;
      r.culSecToDrink += culsec;
      r.stats.culsecReceived += culsec;
      if (giver) {
        giver.stats.given += sips;
        giver.stats.culsecGiven += culsec;
      }
      this.dist!.flows.push({ from: g.id, to: id, sips, culsec, absorbed });
    }
    if (giver) {
      giver.toGive = 0;
      giver.culSecToGive = 0;
    }
  }

  private finalizeDistribution() {
    const d = this.dist;
    if (!d || d.phase !== 'choose') return;
    this.clearTimer();
    d.givers.forEach((g) => {
      this.autoAllocate(g);
      g.done = true;
    });
    const end = () => {
      this.players.forEach((p) => {
        if (p.immune > 0) p.immune--;
      });
      const cb = d.onDone;
      this.dist = null;
      this.mode = 'game';
      cb();
    };
    if (!d.secret) {
      d.givers.forEach((g) => this.applyGiver(g));
      d.phase = 'summary';
      this.after(Math.min(9000, 3500 + d.flows.length * 500), end, true);
      return;
    }
    // révélation une par une
    d.phase = 'reveal';
    const step = () => {
      d.revealIndex++;
      if (d.revealIndex < d.givers.length) {
        this.applyGiver(d.givers[d.revealIndex]);
        this.after(4200, step, true);
      } else {
        const totals: Record<string, number> = {};
        d.flows.forEach((f) => (totals[f.to] = (totals[f.to] ?? 0) + f.sips));
        const best = Object.entries(totals).sort((a, b) => b[1] - a[1])[0];
        if (best) d.pigeon = { id: best[0], sips: best[1] };
        d.phase = 'summary';
        this.after(7000, end, true);
      }
    };
    step();
  }

  // ------------------------------------------------------------ actions
  hostAction(type: string, data: any) {
    this.lastActivity = Date.now();
    if (type === 'host:settings' && this.mode === 'lobby') {
      if (INTENSITIES.some((i) => i.id === data.intensity)) this.settings.intensity = data.intensity;
      if (Array.isArray(data.tables)) {
        this.settings.tables = this.settings.tables.map((t) => {
          const n = data.tables.find((x: any) => x.game === t.game);
          return n ? { ...t, enabled: !!n.enabled, rounds: Math.max(1, Math.min(20, Number(n.rounds) || t.rounds)) } : t;
        });
      }
      if (typeof data.events === 'boolean') this.settings.events = data.events;
      if (typeof data.soft === 'boolean') this.settings.soft = data.soft;
    }
    if (type === 'host:start') this.startSoiree();
    if (type === 'host:skip') this.skip();
    if (type === 'host:lobby') this.backToLobby();
    if (type === 'host:kick') {
      const p = this.player(data?.id);
      if (p && this.mode === 'lobby') {
        this.players = this.players.filter((x) => x !== p);
        if (p.socketId) this.io.to(p.socketId).emit('kicked');
      }
    }
    this.sync();
  }

  playerAction(p: Player, type: string, data: any) {
    this.lastActivity = Date.now();
    if (type === 'drank') {
      if (p.toDrink > 0 || p.culSecToDrink > 0) {
        const parts = [p.toDrink ? `${p.toDrink} gorgée${p.toDrink > 1 ? 's' : ''}` : '', p.culSecToDrink ? `${p.culSecToDrink} cul${p.culSecToDrink > 1 ? 's secs' : ' sec'}` : ''].filter(Boolean);
        this.toast(`✅ ${p.name} a bu ${parts.join(' + ')}`);
        p.toDrink = 0;
        p.culSecToDrink = 0;
      }
    } else if (type === 'ready' && this.mode === 'intro') {
      if (data?.ready === false) this.ready.delete(p.id);
      else this.ready.add(p.id);
      this.checkReady();
    } else if (type === 'avatar') {
      if (data?.photo) this.setPhoto(p, data.photo);
      else this.setAvatar(p, data?.avatar);
    } else if (type.startsWith('dist:')) this.distAction(p, type, data);
    else if (this.mode === 'game' && this.game) {
      // false = action « temps réel » (ex. molette du pachinko) : pas de diffusion complète de l'état
      if (this.game.action(p, type, data) === false) return;
    }
    this.sync();
  }

  // ------------------------------------------------------------ diffusion
  toast(text: string) {
    if (this.soft) text = softText(text);
    if (this.hostSocketId) this.io.to(this.hostSocketId).emit('toast', { text, id: token().slice(0, 6) });
  }
  /** Petit message temps réel pour la TV seulement (sans renvoyer tout l'état). */
  hostLive(data: any) {
    if (this.hostSocketId) this.io.to(this.hostSocketId).emit('live', data);
  }
  /** Envoie un « effet » ponctuel au téléphone d'un joueur (vibration, flash…). */
  fx(p: Player | undefined, kind: string, data: any = {}) {
    if (p?.socketId) this.io.to(p.socketId).emit('fx', { kind, ...data });
  }

  publicPlayer(p: Player) {
    return {
      id: p.id, name: p.name, avatar: p.avatar, color: p.color, connected: p.connected,
      toDrink: p.toDrink, culSecToDrink: p.culSecToDrink, toGive: p.toGive, culSecToGive: p.culSecToGive,
      shield: p.shield, immune: p.immune > 0, stats: p.stats, chips: p.chips,
    };
  }

  private table() {
    const t = this.plan[this.tableIndex];
    if (!t) return null;
    return { index: this.tableIndex, total: this.plan.length, game: t.game, rounds: t.rounds, ...GAME_INFO[t.game], happyHour: this.gainMult > 1 };
  }

  private distView(forId?: string) {
    const d = this.dist;
    if (!d) return null;
    const base: any = { title: d.title, secret: d.secret, phase: d.phase, revealIndex: d.revealIndex, pigeon: d.pigeon ?? null };
    const visibleGivers = d.secret ? d.givers.slice(0, d.phase === 'choose' ? 0 : d.revealIndex + 1) : d.givers;
    base.givers = d.givers.map((g) => ({ id: g.id, sips: g.sips, culsec: g.culsec, done: g.done }));
    base.flows = d.phase === 'choose' && !d.secret
      ? visibleGivers.flatMap((g) => Object.keys({ ...g.alloc, ...g.culsecAlloc }).map((to) => ({ from: g.id, to, sips: g.alloc[to] ?? 0, culsec: g.culsecAlloc[to] ?? 0, absorbed: 0 })))
      : d.flows;
    if (forId) {
      const g = d.givers.find((x) => x.id === forId);
      if (g) {
        base.me = {
          sips: g.sips, culsec: g.culsec, done: g.done, alloc: g.alloc, culsecAlloc: g.culsecAlloc,
          remaining: this.remaining(g), remainingCulsec: this.remainingCulsec(g),
          targets: this.eligibleTargets(g.id).map((t) => ({ id: t.id, max: Math.min(this.capFor(g, t.id), 99) })),
        };
      }
    }
    return base;
  }

  private finalView() {
    if (this.mode !== 'final') return null;
    const ps = this.players;
    const best = (f: (p: Player) => number, min = 1) => {
      const s = [...ps].sort((a, b) => f(b) - f(a))[0];
      return s && f(s) >= min ? { id: s.id, value: f(s) } : null;
    };
    if (this.soft) return this.softFinal(best);
    return {
      titles: [
        { icon: '💥', title: 'Le Gros Coup', desc: 'gorgées distribuées d’un coup', ...best((p) => p.stats.bestGain) },
        { icon: '🍀', title: 'Le Chanceux', desc: 'gorgées distribuées', ...best((p) => p.stats.given) },
        { icon: '🍺', title: 'L’Assoiffé', desc: 'gorgées bues', ...best((p) => p.stats.drunk) },
        { icon: '🐦', title: 'Le Pigeon', desc: 'gorgées reçues des autres', ...best((p) => p.stats.received) },
        { icon: '🥃', title: 'Aimant à culs secs', desc: 'culs secs reçus', ...best((p) => p.stats.culsecReceived) },
      ].filter((t) => t.id),
      ranking: [...ps].sort((a, b) => b.stats.drunk - a.stats.drunk).map((p) => p.id),
    };
  }

  /** Titres du mode soft : liés aux jeux et aux résultats (pas à l'alcool). */
  private softFinal(best: (f: (p: Player) => number, min?: number) => { id: string; value: number } | null) {
    const champ: Record<GameId, { icon: string; title: string }> = {
      roulette: { icon: '🎡', title: 'Roi de la Roulette' },
      bouchon: { icon: '🍾', title: 'Maître du Bouchon' },
      course: { icon: '🏇', title: 'Jockey d’Or' },
      blackjack: { icon: '🃏', title: 'As du Black Jack' },
      sicbo: { icon: '🎲', title: 'Seigneur des Dés' },
      pachinko: { icon: '🔮', title: 'Main d’Or du Pachinko' },
      guichet: { icon: '💵', title: 'Le Caissier Éclair' },
      bar: { icon: '🍹', title: 'Le Roi du Shaker' },
      slots: { icon: '🎰', title: 'Bandit Manchot' },
    };
    const played = [...new Set(this.plan.map((t) => t.game))];
    const titles = [
      { icon: '💥', title: 'Le Gros Coup', desc: 'jetons gagnés d’un coup', ...best((p) => p.stats.bestGain) },
      { icon: '🍀', title: 'Le Veinard', desc: 'paris gagnants', ...best((p) => p.stats.wins) },
      { icon: '🎲', title: 'Le Flambeur', desc: 'jetons misés', ...best((p) => p.stats.staked) },
      { icon: '🕳️', title: 'Le Mécène', desc: 'jetons laissés à la banque', ...best((p) => p.stats.lost) },
      { icon: '🦹', title: 'Le Voleur', desc: 'jetons volés au leader', ...best((p) => p.stats.stolen) },
      ...played.map((g) =>
        g === 'pachinko'
          ? { ...champ[g], desc: 'points en 10 billes', ...best((p) => p.stats.pachinkoBest) }
          : { ...champ[g], desc: 'jetons gagnés à cette table', ...best((p) => p.stats.byGame[g] ?? 0) },
      ),
    ].filter((t) => t.id);
    return { soft: true, titles, ranking: [...this.players].sort((a, b) => b.chips - a.chips).map((p) => p.id) };
  }

  hostState() {
    return {
      code: this.code, mode: this.mode, now: Date.now(), endsAt: this.endsAt, skippable: this.timerSkippable && !!this.timerFn,
      players: this.players.map((p) => this.publicPlayer(p)),
      settings: this.settings, table: this.table(), plan: this.plan,
      game: this.game && (this.mode === 'game' || this.mode === 'distribution' || this.mode === 'tableEnd') ? { id: this.game.id, ...this.game.hostView() } : null,
      dist: this.distView(), event: this.event ? { ...this.event, ...EVENTS[this.event.id] } : null,
      final: this.finalView(), intensityMult: this.intensity,
      ready: this.mode === 'intro' ? [...this.ready] : [],
    };
  }

  playerState(p: Player) {
    return {
      code: this.code, mode: this.mode, now: Date.now(), endsAt: this.endsAt,
      me: { ...this.publicPlayer(p), token: p.token },
      players: this.players.map((x) => ({ id: x.id, name: x.name, avatar: x.avatar, color: x.color, immune: x.immune > 0, connected: x.connected, chips: x.chips })),
      soft: this.soft,
      table: this.table(),
      game: this.game && this.mode === 'game' ? { id: this.game.id, ...this.game.playerView(p) } : null,
      dist: this.distView(p.id), event: this.event ? { ...this.event, ...EVENTS[this.event.id] } : null,
      final: this.finalView(),
      ready: this.mode === 'intro' ? [...this.ready] : [],
    };
  }

  sync() {
    if (this.hostSocketId) this.io.to(this.hostSocketId).emit('state', this.hostState());
    for (const p of this.players) if (p.socketId) this.io.to(p.socketId).emit('state', this.playerState(p));
  }

  destroy() {
    this.clearTimer();
  }
}
