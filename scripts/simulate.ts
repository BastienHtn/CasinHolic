// Bots de test. Le serveur doit tourner (npm run dev ou npm start).
//   npx tsx scripts/simulate.ts 4             → simule une soirée complète, sans écran
//   npx tsx scripts/simulate.ts 3 --join ABCD → 3 bots rejoignent le salon ABCD affiché sur la télé
import { io, type Socket } from 'socket.io-client';

const URL = process.env.URL ?? 'http://localhost:3001';
const N = Number(process.argv[2] ?? 4);
const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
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
    process.exit(0);
  }
});
host.on('toast', (t) => log('  toast:', t.text));

function bot(name: string, code: string) {
  const s: Socket = io(URL, { transports: ['websocket'] });
  const act = (type: string, data: any = {}) => s.emit('player:action', { type, data });
  let busy = false;
  let releaseAt = 0;
  const av = ['🤖', '👾', '🦾', '🛸', '🎃', '🧟', '🐞', '🦕'][Math.floor(Math.random() * 8)];
  s.on('connect', () => s.emit('player:join', { code, name, avatar: av }, (r: any) => r.ok || log('join error', r)));
  s.on('state', async (st: any) => {
    if (st.me.toDrink || st.me.culSecToDrink) if (Math.random() < 0.15) setTimeout(() => act('drank'), 3000 + Math.random() * 6000);
    if (busy) return;
    busy = true;
    await wait(100 + Math.random() * 400);
    const g = st.game;
    if (st.mode === 'distribution' && st.dist?.me && !st.dist.me.done && st.dist.phase === 'choose') {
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
        if (g.phase === 'turn' && !g.isActive && !g.myVote) act('slots:vote', { vote: pick(['win', 'lose']) });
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
      if (g.id === 'course' && g.phase === 'bet' && !g.locked) {
        act('course:bet', { horse: Math.floor(Math.random() * 6), amount: 1 + Math.floor(Math.random() * 5) });
        act('course:lock');
      }
    }
    busy = false;
  });
  s.on('fx', () => {});
}

if (!JOIN) host.emit('host:create', {}, async (r: any) => {
  log('salon', r.code);
  for (let i = 0; i < N; i++) bot(`Bot${i + 1}`, r.code);
  await wait(1500);
  if (process.argv.includes('--quick')) host.emit('host:action', { type: 'host:settings', data: { tables: [{ game: 'slots', rounds: 2, enabled: true }] } });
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
