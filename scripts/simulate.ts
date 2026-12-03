// Bots de test. Le serveur doit tourner (npm run dev ou npm start).
//   npx tsx scripts/simulate.ts 4             → simule une soirée complète, sans écran
//   npx tsx scripts/simulate.ts 3 --join ABCD → 3 bots rejoignent le salon ABCD affiché sur la télé
import { io, type Socket } from 'socket.io-client';

const URL = process.env.URL ?? 'http://localhost:3001';
const N = Number(process.argv[2] ?? 4);
const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const READY_DELAY = () => (process.argv.includes('--slow-ready') ? 45000 : JOIN ? 3000 + Math.random() * 9000 : 200);
const log = (...a: any[]) => console.log(new Date().toISOString().slice(14, 19), ...a);

const joinIdx = process.argv.indexOf('--join');
const JOIN = joinIdx > 0 ? process.argv[joinIdx + 1]?.toUpperCase() : null;
if (JOIN) {
  const names = ['Robert', 'Ginette', 'Jean-Mi', 'Josiane', 'Michou', 'Dédé', 'Lulu', 'Momo'];
  for (let i = 0; i < N; i++) bot(names[i % names.length], JOIN);
  log(`${N} bots ont rejoint ${JOIN} (Ctrl+C pour arrêter)`);
}
const host = io(URL, { transports: ['websocket'], autoConnect: !JOIN });
let lastMode = '';
let lastPhase = '';
let hostState: any = null;
let lastTable = -1;
let prevDrunk: Record<string, number> = {};

host.on('state', (s) => {
  hostState = s;
  const ph = s.game?.phase ?? '';
  if (s.mode !== lastMode || ph !== lastPhase) {
    if (s.game?.id === 'blackjack' && ph === 'result')
      log(`  banque ${s.game.dealer.total} (${s.game.dealer.cards.length} cartes) · joueurs ${s.game.hands.map((h: any) => `${h.total}${h.status === 'bust' ? '✗' : ''}`).join(' ')}`);
    log(`[host] ${s.mode}${s.table ? ' · ' + s.table.game : ''}${ph ? ' · ' + ph : ''}${s.dist ? ' · dist:' + s.dist.phase : ''}`);
    lastMode = s.mode;
    lastPhase = ph;
  }
  if (s.mode === 'tableEnd' && s.table && lastTable !== s.table.index) {
    lastTable = s.table.index;
    const now: Record<string, number> = Object.fromEntries(s.players.map((p: any) => [p.id, p.stats.drunk]));
    const deltas = s.players.map((p: any) => now[p.id] - (prevDrunk[p.id] ?? 0));
    log(`TABLE ${s.table.game}: max +${Math.max(...deltas)} moy +${(deltas.reduce((x: number, y: number) => x + y, 0) / deltas.length).toFixed(1)}`);
    prevDrunk = now;
  }
  if (s.mode === 'final') {
    log('FINAL', JSON.stringify(s.final.titles.map((t: any) => [t.title, s.players.find((p: any) => p.id === t.id)?.name, t.value])));
    log(`MAX bues=${Math.max(...s.players.map((p: any) => p.stats.drunk))} MOY=${Math.round(s.players.reduce((a: number, p: any) => a + p.stats.drunk, 0) / s.players.length)}`);
    for (const p of s.players) log(`  ${p.name}: bues=${p.stats.drunk} données=${p.stats.given} misées=${p.stats.staked} culsecs=${p.stats.culsecReceived}`);
    if (s.settings.soft) for (const p of s.players) log(`  ${p.name}: JETONS=${p.chips} gagnés=${p.stats.gained} perdus=${p.stats.lost} parJeu=${JSON.stringify(p.stats.byGame)}`);
    log('PLAN', s.plan.map((t: any) => t.game).join(' > '));
    process.exit(0);
  }
});
host.on('toast', (t) => log('  toast:', t.text));

function bot(name: string, code: string) {
  const s: Socket = io(URL, { transports: ['websocket'] });
  const act = (type: string, data: any = {}) => s.emit('player:action', { type, data });
  let busy = false;
  let releaseAt = 0;
  const av = ['m1', 'm2', 'm3', 'm4', 'm5', 'f1', 'f2', 'f3', 'f4', 'f5'][Math.floor(Math.random() * 10)];
  s.on('connect', () => s.emit('player:join', { code, name, avatar: av }, (r: any) => r.ok || log('join error', r)));
  let latest: any = null;
  const onState = async (st: any) => {
    latest = st;
    if (st.me.toDrink || st.me.culSecToDrink) if (Math.random() < 0.15) setTimeout(() => act('drank'), 3000 + Math.random() * 6000);
    if (busy) return;
    latest = null;
    busy = true;
    await wait(100 + Math.random() * 400);
    const g = st.game;
    if (st.mode === 'intro' && !st.ready?.includes(st.me.id)) {
      await wait(READY_DELAY());
      act('ready');
    } else if (st.mode === 'distribution' && st.dist?.me && !st.dist.me.done && st.dist.phase === 'choose') {
      const t = pick(st.dist.me.targets as any[]);
      if (t && st.dist.me.remaining > 0) act('dist:add', { target: t.id, delta: 1 });
      if (st.dist.me.remainingCulsec > 0) act('dist:add', { target: t.id, delta: 1, culsec: true });
      act(Math.random() < 0.5 ? 'dist:random' : 'dist:done');
      act('dist:done');
    } else if (st.mode === 'game' && g) {
      if (g.id === 'roulette' && g.phase === 'bet' && !g.locked) {
        act('bet:add', { key: pick(['rouge', 'noir', 'pair', 'd1', 's3', 'n17', 'n0', 'c2']), amount: 1 + Math.floor(Math.random() * 3) });
        if (Math.random() < 0.6) act('bet:lock');
      }
      if (g.id === 'slots') {
        if (g.phase === 'turn' && g.isActive) act('slots:pull');
        if (g.phase === 'turn' && g.canVote && !g.myVote) act('slots:vote', { vote: pick(['win', 'lose']) });
        if (g.phase === 'result' && g.isActive && g.doubleOffered) act('slots:double', { choice: Math.random() < 0.5 });
      }
      if (g.id === 'bouchon') {
        if (g.phase === 'bet' && !g.locked) {
          act('bouchon:bet', { amount: 1 + Math.floor(Math.random() * 3) });
          act('bouchon:lock');
        }
        if ((g.phase === 'ready' || g.phase === 'bet') && !g.holding && Math.random() < 0.9) act('bouchon:press');
        if (g.phase === 'rising' && g.participant && !g.cashed && !releaseAt) {
          releaseAt = Date.now() + 1000 + Math.random() * 8000;
          setTimeout(() => {
            act('bouchon:release');
            releaseAt = 0;
          }, releaseAt - Date.now());
        }
      }
      if (g.id === 'blackjack') {
        if (g.phase === 'turn' && g.isActive) {
          await wait(JOIN ? 1200 + Math.random() * 1500 : 100);
          const t = g.hand?.total ?? 21;
          act(t < 16 || (t < 18 && Math.random() < 0.3) ? 'bj:hit' : 'bj:stand');
        }
      }
      if (g.id === 'sicbo' && g.phase === 'bet' && !g.locked) {
        act('sicbo:add', { key: pick(['petit', 'grand', 'pair', 'impair', 'triple', 'c3', 'd5', 't10', 't11', 't4']), amount: 1 + Math.floor(Math.random() * 2) });
        act('sicbo:lock');
      }
      if (g.id === 'pachinko' && g.phase === 'turn' && g.isActive) {
        // un joueur qui ajuste sa molette autour de 0,35 pendant ses 10 billes
        if (!g.started && !releaseAt) {
          releaseAt = 1;
          await wait(JOIN ? 2500 : 200);
          let n = 0;
          const iv = setInterval(() => {
            act('pachi:power', { p: 0.35 + Math.sin(n++ / 4) * 0.12 });
            if (n > (JOIN ? 200 : 30)) {
              clearInterval(iv);
              releaseAt = 0;
            }
          }, JOIN ? 100 : 400);
        }
      }
      if ((g.id === 'guichet' || g.id === 'bar') && g.phase === 'play' && !releaseAt) {
        // chacun joue à sa vitesse : un billet / une bouteille toutes les 0,6 à 1,6 s, avec des erreurs
        releaseAt = 1;
        const speed = 600 + Math.random() * 1000;
        const round = g.round;
        let bills: number[] = [];
        let k = 0;
        let layers: string[] = [];
        const iv = setInterval(() => {
          const cur = latest?.game ?? g;
          if (cur.phase !== 'play' || cur.round !== round) {
            clearInterval(iv);
            releaseAt = 0;
            return;
          }
          if (g.id === 'guichet') {
            const left = g.target - bills.reduce((a, b) => a + b, 0);
            const v = [50, 20, 10, 5, 2, 1].find((b) => b <= left) ?? 1;
            bills = Math.random() < 0.15 && bills.length ? bills.slice(0, -1) : [...bills, v];
            act('cash:set', { bills });
          } else {
            // la commande se lit sur la TV (état de l'hôte), pas sur le téléphone
            const target: string[] = hostState?.game?.target ?? [];
            const right = target[k];
            const b = Math.random() < 0.12 ? pick(['curacao', 'vodka', 'whisky', 'rhum', 'coca', 'jus']) : right;
            if (!b) return;
            act('bar:set', { layers: [...layers, b] });
            layers = b === right ? [...layers, b] : []; // mauvaise couche : verre à refaire
            k = layers.length;
          }
        }, speed);
      }
      if (g.id === 'course' && g.phase === 'bet' && !g.locked) {
        act('course:bet', { horse: Math.floor(Math.random() * 6), amount: 1 + Math.floor(Math.random() * 5) });
        act('course:lock');
      }
    }
    busy = false;
    if (latest) onState(latest);
  };
  s.on('state', onState);
  s.on('fx', () => {});
}

if (!JOIN) host.emit('host:create', {}, async (r: any) => {
  log('salon', r.code);
  for (let i = 0; i < N; i++) bot(`Bot${i + 1}`, r.code);
  await wait(1500);
  if (process.argv.includes('--quick')) host.emit('host:action', { type: 'host:settings', data: { tables: [{ game: 'slots', rounds: 2, enabled: true }] } });
  const only = process.argv.indexOf('--only');
  if (only > 0) {
    const games = ['roulette', 'bouchon', 'course', 'blackjack', 'slots', 'sicbo', 'pachinko', 'guichet', 'bar'];
    host.emit('host:action', { type: 'host:settings', data: { tables: games.map((g) => ({ game: g, rounds: 2, enabled: g === process.argv[only + 1] })) } });
  }
  if (process.argv.includes('--soft')) host.emit('host:action', { type: 'host:settings', data: { soft: true } });
  await wait(300);
  host.emit('host:action', { type: 'host:start' });
  // on accélère les écrans d'intro / fin de table
  setInterval(() => {
    if (hostState && ['intro', 'tableEnd', 'event'].includes(hostState.mode)) host.emit('host:action', { type: 'host:skip' });
    if (hostState?.mode === 'distribution' && hostState.dist?.phase !== 'choose') host.emit('host:action', { type: 'host:skip' });
  }, 1200);
});

if (!JOIN) setTimeout(() => {
  log('TIMEOUT – la soirée ne s’est pas terminée');
  process.exit(1);
}, 25 * 60_000);
