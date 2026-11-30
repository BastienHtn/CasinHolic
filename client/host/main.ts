import { Application, Container } from 'pixi.js';
import gsap from 'gsap';
import QRCode from 'qrcode';
import { io } from 'socket.io-client';
import { GAME_INFO, INTENSITIES, LIMITS, type GameId } from '../../shared/game-data.ts';
import { sfx, toggleMute, unlockAudio } from './sfx.ts';
import { mountLogo } from '../shared/logo.ts';
import { H, W, esc, type Scene } from './scenes/base.ts';
import { RouletteScene } from './scenes/roulette.ts';
import { SlotsScene } from './scenes/slots.ts';
import { BouchonScene } from './scenes/bouchon.ts';
import { CourseScene } from './scenes/course.ts';

// Temps réel strict : pas de « lissage » qui ralentit les animations quand l'onglet rame.
gsap.ticker.lagSmoothing(0);

const $ = (sel: string) => document.querySelector(sel) as HTMLElement;
const socket = io({ transports: ['websocket', 'polling'] });

let state: any = null;
let ips: string[] = [];
let selectedIp = '';
let endsAtLocal = 0;
let scene: Scene | null = null;
let sceneGame: GameId | null = null;
let overlayKey = '';
const players = new Map<string, any>();

// ------------------------------------------------------------ Pixi
const app = new Application();
const world = new Container();
const hudInner = document.createElement('div');
hudInner.style.cssText = `position:absolute;left:0;top:0;width:${W}px;height:${H}px;transform-origin:0 0`;
$('#hud').appendChild(hudInner);

async function initPixi() {
  try {
    await Promise.race([Promise.all(['40px Righteous', '40px Limelight', '20px "Josefin Sans"'].map((f) => document.fonts.load(f))), new Promise((r) => setTimeout(r, 2000))]);
  } catch {}
  await app.init({ resizeTo: $('#canvas'), antialias: true, backgroundAlpha: 0, resolution: Math.min(2, window.devicePixelRatio), autoDensity: true });
  $('#canvas').appendChild(app.canvas);
  app.stage.addChild(world);
  app.ticker.add((t) => scene?.tick(Math.min(0.05, t.deltaMS / 1000)));
  window.addEventListener('resize', layout);
  new ResizeObserver(layout).observe($('#stage'));
  layout();
}
function layout() {
  const el = $('#stage');
  const w = el.clientWidth;
  const h = el.clientHeight;
  const s = Math.min(w / W, h / H);
  const ox = (w - W * s) / 2;
  const oy = (h - H * s) / 2;
  world.scale.set(s);
  world.position.set(ox, oy);
  hudInner.style.transform = `translate(${ox}px, ${oy}px) scale(${s})`;
}

function setScene(game: GameId | null) {
  if (game === sceneGame) return;
  scene?.destroy();
  scene = null;
  sceneGame = game;
  world.removeChildren();
  hudInner.innerHTML = '';
  if (!game) return;
  const ctx = { player: (id: string) => players.get(id) };
  const Ctor = { roulette: RouletteScene, slots: SlotsScene, bouchon: BouchonScene, course: CourseScene }[game];
  scene = new Ctor(ctx, hudInner);
  world.addChild(scene.root);
}

// ------------------------------------------------------------ connexion
function createRoom() {
  socket.emit('host:create', {}, (r: any) => {
    sessionStorage.setItem('casinholic-host', JSON.stringify({ code: r.code, hostToken: r.hostToken }));
    ips = r.ips;
  });
}
socket.on('connect', () => {
  const saved = sessionStorage.getItem('casinholic-host');
  if (saved) {
    socket.emit('host:resume', JSON.parse(saved), (r: any) => {
      if (r.ok) ips = r.ips;
      else createRoom();
    });
  } else createRoom();
});
socket.on('state', (s: any) => {
  state = s;
  players.clear();
  s.players.forEach((p: any) => players.set(p.id, p));
  endsAtLocal = s.endsAt ? Date.now() + (s.endsAt - s.now) : 0;
  render();
});
socket.on('toast', (t: { text: string }) => toast(t.text));

const act = (type: string, data: any = {}) => socket.emit('host:action', { type, data });

// ------------------------------------------------------------ rendu général
function render() {
  const s = state;
  $('#app').classList.toggle('lobby', s.mode === 'lobby');
  $('#room-chip').textContent = s.code;
  $('#skip').classList.toggle('hidden', !s.skippable);
  const t = s.table;
  $('#table-info').innerHTML = t && s.mode !== 'lobby' && s.mode !== 'final'
    ? `Table <b>${t.index + 1}/${t.total}</b> · ${t.icon} <b>${t.name}</b>${t.happyHour ? '<span class="hh">HAPPY HOUR ×2</span>' : ''}`
    : s.mode === 'lobby' ? 'En attente des joueurs…' : 'Fin de soirée';
  renderSidebar();
  const showGame = s.game && ['game', 'distribution', 'tableEnd'].includes(s.mode);
  setScene(showGame ? s.game.id : null);
  if (showGame && scene) scene.update(s);
  $('#hud').style.opacity = s.mode === 'game' ? '1' : '0.25';
  renderOverlay();
}

function renderSidebar() {
  const s = state;
  if (s.mode === 'lobby') return ($('#sidebar').innerHTML = '');
  const list = [...s.players].sort((a, b) => b.toDrink + b.culSecToDrink * 5 - (a.toDrink + a.culSecToDrink * 5));
  $('#sidebar').innerHTML =
    `<div class="side-title">À BOIRE MAINTENANT</div>` +
    list
      .map((p: any) => {
        const badges = [
          p.toDrink ? `<span class="badge drink">🍺 ${p.toDrink}</span>` : '',
          p.culSecToDrink ? `<span class="badge culsec">🥃 ${p.culSecToDrink}</span>` : '',
          p.toGive ? `<span class="badge give">→ ${p.toGive}</span>` : '',
          p.culSecToGive ? `<span class="badge give">→ 🥃${p.culSecToGive}</span>` : '',
          p.shield ? `<span class="badge">🛡️${p.shield}</span>` : '',
          p.immune ? `<span class="badge">👑</span>` : '',
        ].join('');
        return `<div class="pcard ${p.connected ? '' : 'off'}" style="--c:${p.color}">
          <div class="av">${p.avatar}</div>
          <div><div class="nm">${esc(p.name)}</div><div class="sub">${p.stats.drunk} bues · ${p.stats.given} données</div></div>
          <div class="badges">${badges}</div></div>`;
      })
      .join('');
}

function renderOverlay() {
  const s = state;
  const ov = $('#overlay');
  if (s.mode === 'lobby') return renderLobby();
  // clé pour éviter de reconstruire (et de rejouer les animations) à chaque synchro
  let key = s.mode;
  if (s.mode === 'intro') key += s.table?.index;
  if (s.mode === 'event') key += s.event?.id;
  if (s.mode === 'final') key += 'f';
  if (s.mode === 'distribution') key = 'dist' + JSON.stringify([s.dist.phase, s.dist.revealIndex, s.dist.flows, s.dist.givers]);
  if (s.mode === 'tableEnd') key += s.table?.index + JSON.stringify(s.players.map((p: any) => p.stats.drunk));
  if (s.mode === 'game') key = 'game';
  if (key === overlayKey) return;
  const prevMode = overlayKey.slice(0, 4);
  overlayKey = key;

  if (s.mode === 'game') return void (ov.innerHTML = '');
  if (s.mode === 'intro') {
    const t = s.table;
    const rules: Record<GameId, string[]> = {
      roulette: [`Mise 1 à ${LIMITS.rouletteBet} gorgées par pari (${LIMITS.rouletteTotal} max)`, 'Chances simples ×1 · Douzaines ×2 · Sixains ×4', 'Plein = CUL SEC + immunité 👑', 'Zéro = tes chances simples vont en prison 🔒'],
      slots: ['Chacun son tour : tire le levier sur ton tel', 'Remplis ta cagnotte de gorgées', 'Quitte ou double après chaque gain', 'À la fin : distribution secrète !'],
      bouchon: [`Mise 1 à ${LIMITS.bouchonBet} gorgées`, 'Garde le pouce appuyé sur ton écran', 'Lâche pour encaisser mise × multiplicateur', 'Si le bouchon saute avant : tu bois'],
      course: [`Parie 1 à ${LIMITS.courseBet} gorgées sur un cheval`, 'Plus la cote est grosse, plus ça rapporte', 'Le gros outsider paie un CUL SEC', 'Mauvais cheval = tu bois ta mise'],
    };
    ov.innerHTML = `<div class="intro">
      <div class="step">Table ${t.index + 1} / ${t.total} · ${t.rounds} ${GAME_INFO[t.game as GameId].unit}</div>
      <div class="icon">${t.icon}</div><h1>${t.name}</h1><p>${t.tagline}</p>
      <div class="rules">${rules[t.game as GameId].map((r) => `<span>${r}</span>`).join('')}</div>
      ${t.happyHour ? '<div class="hh-banner">🍹 HAPPY HOUR : GAINS ×2 🍹</div>' : ''}</div>`;
    gsap.from('.intro .icon', { scale: 0, rotation: -180, duration: 0.8, ease: 'back.out(1.7)' });
    gsap.from('.intro h1', { y: 80, opacity: 0, duration: 0.6, delay: 0.2 });
    gsap.from('.intro .rules span', { y: 30, opacity: 0, stagger: 0.12, delay: 0.5 });
    sfx.fanfare();
    return;
  }
  if (s.mode === 'event') {
    const e = s.event;
    const target = e.target ? players.get(e.target) : null;
    ov.innerHTML = `<div class="intro panel" style="padding:50px 70px">
      <div class="step">Événement</div><div class="icon">${e.icon}</div><h1 class="pink" style="color:var(--pink)">${e.title}</h1><p>${e.text}</p>
      ${target ? `<p style="font-size:42px;margin-top:20px">${target.avatar} <b style="color:${target.color}">${esc(target.name)}</b></p>` : ''}</div>`;
    gsap.from('.intro', { scale: 0.3, opacity: 0, duration: 0.6, ease: 'back.out(1.6)' });
    sfx.bigWin();
    return;
  }
  if (s.mode === 'distribution') return renderDistribution(prevMode !== 'dist');
  if (s.mode === 'tableEnd') return renderBoard(`Fin de la table ${s.table.index + 1}`, false);
  if (s.mode === 'final') return renderFinal();
}

function tag(id: string, big = false) {
  const p = players.get(id);
  if (!p) return '?';
  return `<span style="color:${p.color};${big ? 'font-size:28px' : ''}">${p.avatar} ${esc(p.name)}</span>`;
}

function renderDistribution(fresh: boolean) {
  const d = state.dist;
  const ov = $('#overlay');
  const flowHtml = (f: any) => {
    const parts = [];
    if (f.sips) parts.push(`<span class="amt">+${f.sips} 🍺</span>`);
    if (f.culsec) parts.push(`<span class="amt cs">🥃 ×${f.culsec}</span>`);
    if (f.absorbed) parts.push(`<span style="font-size:14px">🛡️ -${f.absorbed}</span>`);
    return `<div class="flow">${tag(f.from)} <span class="arrow">➜</span> ${tag(f.to)} ${parts.join('')}</div>`;
  };
  let body = '';
  if (d.phase === 'choose') {
    const givers = d.givers.map((g: any) => `<div class="giver ${g.done ? 'done' : ''}" style="--c:${players.get(g.id)?.color}">${tag(g.id)} <span class="left">${g.sips ? g.sips + ' 🍺' : ''}${g.culsec ? ' ' + g.culsec + ' 🥃' : ''}</span>${g.done ? ' ✔' : ''}</div>`).join('');
    body = `<div class="subtitle">${d.secret ? 'Chacun répartit sa cagnotte EN SECRET sur son téléphone… (½ max par personne)' : 'Les gagnants choisissent leurs victimes sur leur téléphone !'}</div>
      <div class="givers">${givers}</div>
      ${d.secret ? '<div style="text-align:center;font-size:80px">🤫</div>' : `<div class="flows">${d.flows.filter((f: any) => f.sips || f.culsec).map(flowHtml).join('')}</div>`}`;
  } else if (d.phase === 'reveal') {
    const g = d.givers[d.revealIndex];
    const p = players.get(g.id);
    const mine = d.flows.filter((f: any) => f.from === g.id);
    body = `<div class="subtitle">Révélation ${d.revealIndex + 1} / ${d.givers.length}</div>
      <div class="reveal-giver"><div class="av">${p?.avatar}</div><div class="nm" style="color:${p?.color}">${esc(p?.name ?? '')}</div><div class="subtitle">distribue ${g.sips} gorgées${g.culsec ? ' et ' + g.culsec + ' cul sec' : ''}</div></div>
      <div class="flows">${mine.map(flowHtml).join('')}</div>`;
    sfx.whoosh();
  } else {
    if (d.pigeon) {
      const p = players.get(d.pigeon.id);
      body = `<div class="pigeon"><div class="av">${p?.avatar}</div><h1>LE PIGEON</h1><div style="font-size:40px;color:${p?.color};font-weight:800">${esc(p?.name ?? '')}</div><div class="subtitle" style="font-size:28px">reçoit ${d.pigeon.sips} gorgées au total 🐦</div></div>`;
      sfx.bigWin();
    } else {
      body = `<div class="flows">${d.flows.map(flowHtml).join('') || '<div class="empty">Personne n’a rien reçu !</div>'}</div><div class="subtitle" style="margin-top:20px">À boire ! 🍻</div>`;
      sfx.chip();
    }
  }
  ov.innerHTML = `<div class="dist panel"><h1>${esc(d.title)}</h1>${body}</div>`;
  if (fresh) gsap.from('.dist', { y: 60, opacity: 0, duration: 0.45, ease: 'back.out(1.5)' });
}

function renderBoard(title: string, withActions: boolean) {
  const list = [...state.players].sort((a: any, b: any) => b.stats.drunk - a.stats.drunk);
  $('#overlay').innerHTML = `<div class="board panel"><h1>${title}</h1>
    <div class="rank-row rank-head"><span></span><span></span><span></span><span class="stat">BUES</span><span class="stat">DONNÉES</span><span class="stat">MISÉES</span></div>
    ${list.map((p: any, i: number) => `<div class="rank-row" style="--c:${p.color};animation:slidein .4s ${i * 0.08}s both"><span class="pos">${i + 1}</span><span class="av">${p.avatar}</span><b>${esc(p.name)}</b>
      <span class="stat"><b>${p.stats.drunk}</b>${p.stats.culsecReceived ? ` <small>+${p.stats.culsecReceived} 🥃</small>` : ''}</span><span class="stat">${p.stats.given}</span><span class="stat">${p.stats.staked}</span></div>`).join('')}
    ${withActions ? '' : '<div class="subtitle" style="text-align:center;color:var(--muted);margin-top:10px">Pensez à boire ce que vous devez ! 🍺</div>'}</div>`;
}

function renderFinal() {
  const f = state.final;
  const cards = f.titles
    .map((t: any, i: number) => {
      const p = players.get(t.id);
      return `<div class="title-card" style="animation-delay:${i * 0.25}s"><div class="ic">${t.icon}</div><h3>${t.title}</h3><div class="who">${p?.avatar}<b style="color:${p?.color}">${esc(p?.name ?? '')}</b></div><div class="val">${t.value} ${t.desc}</div></div>`;
    })
    .join('');
  const list = f.ranking.map((id: string) => players.get(id)).filter(Boolean);
  $('#overlay').innerHTML = `<div class="board panel" style="width:min(1300px,94%)"><h1>🏆 Fin de soirée 🏆</h1><div class="titles">${cards}</div>
    ${list.slice(0, 6).map((p: any, i: number) => `<div class="rank-row" style="--c:${p.color}"><span class="pos">${i + 1}</span><span class="av">${p.avatar}</span><b>${esc(p.name)}</b><span class="stat"><b>${p.stats.drunk}</b><small>bues</small></span><span class="stat">${p.stats.given}<small>données</small></span><span class="stat">${p.stats.staked}<small>misées</small></span></div>`).join('')}
    <div class="actions"><button class="big-btn" id="replay">Rejouer</button><button class="ghost-btn" id="tolobby">Retour au salon</button></div></div>`;
  $('#replay').onclick = () => act('host:start');
  $('#tolobby').onclick = () => act('host:lobby');
  sfx.bigWin();
}

// ------------------------------------------------------------ salon
let lobbyBuilt = false;
async function renderLobby() {
  const s = state;
  const ov = $('#overlay');
  if (overlayKey !== 'lobby' + s.code) {
    overlayKey = 'lobby' + s.code;
    lobbyBuilt = false;
  }
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  if (!selectedIp) selectedIp = ips[0] ?? location.hostname;
  const host = local ? `${selectedIp}${location.port ? ':' + location.port : ''}` : location.host;
  const url = `${location.protocol}//${host}/play/?room=${s.code}`;
  if (!lobbyBuilt) {
    lobbyBuilt = true;
    ov.innerHTML = `<div class="lobby-wrap">
      <div class="panel join-card">
        <h2 class="gold">Rejoins la table</h2>
        <img id="qr" alt="QR code" />
        <div class="code">${s.code}</div>
        <div class="url" id="join-url"></div>
        ${local && ips.length > 1 ? `<select id="ip-select">${ips.map((ip) => `<option ${ip === selectedIp ? 'selected' : ''}>${ip}</option>`).join('')}</select>` : ''}
        <div style="color:var(--muted);font-size:14px">Scanne le QR code ou ouvre l’adresse<br>sur ton téléphone (même Wi‑Fi).</div>
      </div>
      <div class="panel players-card"><div class="hero-logo" id="hero-logo"></div><h2>Les joueurs <span class="gold" id="pcount"></span></h2><div class="players-grid" id="pgrid"></div></div>
      <div class="panel settings-card" id="settings"></div>
    </div>`;
    mountLogo($('#hero-logo'), { layout: 'col' });
    const sel = document.getElementById('ip-select') as HTMLSelectElement | null;
    if (sel) sel.onchange = () => {
      selectedIp = sel.value;
      lobbyBuilt = false;
      renderLobby();
    };
    gsap.from('.lobby-wrap .panel', { y: 40, opacity: 0, stagger: 0.1, duration: 0.5 });
  }
  $('#join-url').textContent = url;
  const qr = $('#qr') as HTMLImageElement;
  if (qr.dataset.url !== url) {
    qr.dataset.url = url;
    qr.src = await QRCode.toDataURL(url, { margin: 1, width: 520, color: { dark: '#06180f', light: '#ffffff' } });
  }
  $('#pcount').textContent = s.players.length ? `(${s.players.length})` : '';
  $('#pgrid').innerHTML = s.players.length
    ? s.players.map((p: any) => `<div class="pbig ${p.connected ? '' : 'off'}" style="--c:${p.color};${p.connected ? '' : 'opacity:.4'}"><button class="kick" data-kick="${p.id}">✕</button><div class="av">${p.avatar}</div><div class="nm" style="color:${p.color}">${esc(p.name)}</div></div>`).join('')
    : '<div class="empty">Personne pour l’instant…<br>Sortez les téléphones ! 📱</div>';
  document.querySelectorAll('[data-kick]').forEach((b) => ((b as HTMLElement).onclick = () => act('host:kick', { id: (b as HTMLElement).dataset.kick })));
  renderSettings();
}

function renderSettings() {
  const st = state.settings;
  const el = $('#settings');
  const focused = document.activeElement as HTMLElement | null;
  if (focused && el.contains(focused) && focused.tagName === 'INPUT' && focused.getAttribute('type') === 'number') return;
  el.innerHTML = `<h2 class="gold">La soirée</h2>
    ${st.tables.map((t: any) => `<div class="set-row"><span class="ic">${GAME_INFO[t.game as GameId].icon}</span>
      <span class="lbl">${GAME_INFO[t.game as GameId].name}<small>${GAME_INFO[t.game as GameId].unit}</small></span>
      <input type="number" min="1" max="20" value="${t.rounds}" data-rounds="${t.game}" />
      <input type="checkbox" ${t.enabled ? 'checked' : ''} data-enable="${t.game}" /></div>`).join('')}
    <div><div style="margin-bottom:6px;font-weight:600">Intensité</div><div class="seg">${INTENSITIES.map((i) => `<button data-int="${i.id}" class="${st.intensity === i.id ? 'on' : ''}">${i.label}<br><small>×${i.mult}</small></button>`).join('')}</div></div>
    <div class="set-row"><span class="ic">🎲</span><span class="lbl">Événements surprise<small>Happy Hour, Tournée, Vengeance…</small></span><input type="checkbox" ${st.events ? 'checked' : ''} id="ev" /></div>
    <button class="big-btn" id="start" ${state.players.filter((p: any) => p.connected).length < 2 ? 'disabled' : ''}>Lancer la soirée</button>
    <div style="text-align:center;color:var(--muted);font-size:13px">2 joueurs minimum · L’abus d’alcool est dangereux, buvez de l’eau entre les tables 💧</div>`;
  const send = () => {
    const tables = st.tables.map((t: any) => ({
      game: t.game,
      rounds: Number((el.querySelector(`[data-rounds="${t.game}"]`) as HTMLInputElement).value),
      enabled: (el.querySelector(`[data-enable="${t.game}"]`) as HTMLInputElement).checked,
    }));
    act('host:settings', { tables, events: ($('#ev') as HTMLInputElement).checked });
  };
  el.querySelectorAll('input').forEach((i) => (i.onchange = send));
  el.querySelectorAll('[data-int]').forEach((b) => ((b as HTMLElement).onclick = () => act('host:settings', { intensity: (b as HTMLElement).dataset.int })));
  $('#start').onclick = () => {
    unlockAudio();
    act('host:start');
  };
}

// ------------------------------------------------------------ toasts, minuteur, boutons
function toast(text: string) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = text;
  $('#toasts').prepend(el);
  setTimeout(() => el.classList.add('out'), 5000);
  setTimeout(() => el.remove(), 5500);
  while ($('#toasts').children.length > 6) $('#toasts').lastElementChild?.remove();
}

let lastSec = -1;
setInterval(() => {
  const timer = $('#timer');
  const show = !!endsAtLocal && state && ['game', 'distribution'].includes(state.mode);
  timer.classList.toggle('hidden', !show);
  if (!show) return;
  const left = Math.max(0, (endsAtLocal - Date.now()) / 1000);
  const sec = Math.ceil(left);
  $('#timer-text').textContent = String(sec);
  timer.classList.toggle('urgent', sec <= 5);
  const total = Math.max(left, 30);
  ($('#timer-ring') as any).style.strokeDashoffset = String(106.8 * (1 - left / total));
  if (sec !== lastSec && sec <= 5 && sec > 0 && state.game?.phase === 'bet') sfx.tick(0.4);
  lastSec = sec;
}, 200);

$('#skip').onclick = () => act('host:skip');
$('#mute').onclick = () => {
  unlockAudio();
  $('#mute').textContent = toggleMute() ? '🔇' : '🔊';
};
$('#fullscreen').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen());
document.addEventListener('pointerdown', unlockAudio, { once: false });

mountLogo($('#logo'));
initPixi();
