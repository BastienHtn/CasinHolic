import { Application, Container, UPDATE_PRIORITY } from 'pixi.js';
import gsap from 'gsap';
import QRCode from 'qrcode';
import { io } from 'socket.io-client';
import { GAME_INFO, INTENSITIES, LIMITS, SOFT_START, type GameId } from '../../shared/game-data.ts';
import { setSfxVolume, sfx, unlockAudio } from './sfx.ts';
import { musicGain, pauseMusic, setMusicVolume, startMusic } from './music.ts';
import { mountLogo } from '../shared/logo.ts';
import { avatarHtml } from '../../shared/avatars.ts';
import { rulesFor } from '../shared/rules.ts';
import { watchBuild } from '../shared/build.ts';
import { applySoft } from '../shared/soft.ts';
import { initGoldText } from '../shared/gold.ts';
import { createAmbience } from './ambience.ts';
import { AutoRes, gpuInfo, setupDiag } from './perf.ts';
import { bakeTextures, setTextureMode, texturesBaked } from './textures.ts';
import { H, W, esc, type Scene } from './scenes/base.ts';
import { RouletteScene } from './scenes/roulette.ts';
import { SlotsScene } from './scenes/slots.ts';
import { BouchonScene } from './scenes/bouchon.ts';
import { CourseScene } from './scenes/course.ts';
import { BlackjackScene } from './scenes/blackjack.ts';
import { Blackjack3DScene } from './three/blackjack3d.ts';
import { Stage3D, webglAvailable } from './three/stage3d.ts';
import { Roulette3DScene } from './three/roulette3d.ts';
import { Slots3DScene } from './three/slots3d.ts';
import { Bouchon3DScene } from './three/bouchon3d.ts';
import { Course3DScene } from './three/course3d.ts';
import { SicBoScene } from './scenes/sicbo.ts';
import { SicBo3DScene } from './three/sicbo3d.ts';
import { PachinkoScene } from './scenes/pachinko.ts';
import { Pachinko3DScene } from './three/pachinko3d.ts';
import { BarScene, GuichetScene } from './scenes/quick.ts';
import { Bar3DScene, Guichet3DScene } from './three/quick3d.ts';

// Diagnostic : ?webgl1 simule un appareil sans WebGL 2 (certaines WebView d'Android TV).
if (new URLSearchParams(location.search).has('webgl1')) {
  const orig = HTMLCanvasElement.prototype.getContext;
  (HTMLCanvasElement.prototype as any).getContext = function (this: HTMLCanvasElement, type: string, ...args: any[]) {
    return type === 'webgl2' ? null : (orig as any).call(this, type, ...args);
  };
}

// Temps réel strict : pas de « lissage » qui ralentit les animations quand l'onglet rame.
gsap.ticker.lagSmoothing(0);

const $ = (sel: string) => document.querySelector(sel) as HTMLElement;
const socket = io({ transports: ['websocket', 'polling'] });
watchBuild(socket);

let state: any = null;
let ips: string[] = [];
let selectedIp = '';
let endsAtLocal = 0;
let scene: Scene | null = null;
let sceneGame: GameId | null = null;
let overlayKey = '';
const players = new Map<string, any>();

// Rendu 3D (Three.js, low-poly) par défaut ; la 2D (Pixi) reste disponible en secours.
type RenderMode = '3d' | '2d';
const qsMode = new URLSearchParams(location.search).get('rendu');
let renderMode: RenderMode = (qsMode === '2d' || qsMode === '3d' ? qsMode : (localStorage.getItem('casinholic-render') as RenderMode)) || '3d';
let stage3d: Stage3D | null = null;
let stage3dError = '';

// Qualité : « éco » pour les petits processeurs graphiques (Google TV, boîtiers Android) —
// moins de pixels calculés, pas d'anticrénelage ni d'ombres, 30 images/s.
// « léger » (TV légère) pour les plus faibles (puce graphique d'entrée de gamme détectée) : éco + encore moins de pixels
// et les décors animés coupés. La résolution 3D s'adapte ensuite toute seule aux images/s réellement obtenues.
type Quality = 'hd' | 'eco' | 'lite';
const QUALITY_KEY = 'casinholic-quality';
const isTvApp = /CasinholicTV/.test(navigator.userAgent);
const gpu = gpuInfo();
const quality: Quality =
  (localStorage.getItem(QUALITY_KEY) as Quality) ||
  (gpu.weak ? 'lite' : isTvApp || (/Android/.test(navigator.userAgent) && (navigator.hardwareConcurrency || 8) <= 4) ? 'eco' : 'hd');
const lite = quality === 'lite';
const eco = quality !== 'hd'; // le profil léger inclut tout le profil éco
if (eco) document.documentElement.classList.add('eco');
if (lite) document.documentElement.classList.add('lite');
const autoRes = new AutoRes(eco ? 30 : 60, lite ? 0.55 : 0.5);
// petite TV : textures SVG à filtres converties une fois en image bitmap (sinon recalculées à chaque redessin)
if (eco) void bakeTextures();
// temps de calcul par image (affichés par le compteur de diagnostic) et expérience en cours
const prof = { tick: 0, r3d: 0, pixi: 0, frames: 0 };
let profShown = { tick: 0, r3d: 0, pixi: 0 };
let skip3d = false;
let zoom = 1; // taille de l'affichage (A− / A+), voir plus bas
// Appli TV : en qualité LÉGER, l'appli affiche la page en 540p agrandi (4× moins de pixels à composer, voir
// MainActivity). C'est la page qui choisit ; si le mode change, l'appli recharge la page d'elle-même.
const tvBridge = (window as any).CasinholicTV as { isLowRes(): boolean; setLowRes(on: boolean): void } | undefined;
const lowRes = !!tvBridge?.isLowRes?.();
try {
  tvBridge?.setLowRes?.(lite);
} catch {}
/** Pixels réellement calculés par pixel CSS : le zoom CSS ne change pas devicePixelRatio, on le compte nous-mêmes. */
function pixelRatios() {
  // en 540p, la page est affichée à l'échelle 0,5 : devicePixelRatio ne le voit pas
  const phys = window.devicePixelRatio * (lowRes ? 0.5 : 1) * zoom;
  const r = lowRes
    ? { pixi: phys, three: phys } // la définition est déjà divisée par deux dans chaque sens
    : lite
    ? { pixi: Math.max(0.5, phys * 0.6), three: Math.max(0.35, phys * 0.5) }
    : eco
      ? { pixi: Math.max(0.5, phys * 0.75), three: Math.max(0.4, phys * 0.6) }
      : { pixi: Math.min(2 * zoom, phys), three: Math.min(1.75 * zoom, phys) };
  r.three *= autoRes.scale; // résolution adaptative (voir perf.ts)
  return r;
}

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
  await app.init({ resizeTo: $('#canvas'), antialias: !eco, backgroundAlpha: 0, resolution: pixelRatios().pixi, autoDensity: true });
  if (eco) app.ticker.maxFPS = 30;
  $('#canvas').appendChild(app.canvas);
  app.stage.addChild(world);
  if (webglAvailable()) {
    try {
      stage3d = new Stage3D($('#canvas3d'), eco);
    } catch (e) {
      console.warn('3D indisponible, rendu 2D', e);
      stage3dError = String((e as Error)?.message ?? e);
    }
  }
  if (!stage3d) renderMode = '2d';
  updateRenderButton();
  // temps de rendu de Pixi : il dessine dans son propre écouteur (priorité LOW), on l'encadre
  let pixiT0 = 0;
  app.ticker.add(() => void (pixiT0 = performance.now()), null, UPDATE_PRIORITY.LOW + 1);
  app.ticker.add(() => {
    prof.pixi += performance.now() - pixiT0;
    prof.frames++;
  }, null, UPDATE_PRIORITY.UTILITY);
  app.ticker.add((t) => {
    const t0 = performance.now();
    scene?.tick(Math.min(0.05, t.deltaMS / 1000));
    const t1 = performance.now();
    const view = renderMode === '3d' && !skip3d ? ((scene as any)?.view3d ?? null) : null;
    stage3d?.render(view);
    prof.tick += t1 - t0;
    prof.r3d += performance.now() - t1;
    if (autoRes.feed(t.deltaMS, !!(stage3d && view))) layout();
    if (scene) $('#app').classList.remove('no-scene'); // première image du jeu dessinée : on réaffiche les canevas
  });
  if (state) {
    sceneGame = null;
    render();
  }
  if (!scene) pauseCanvases(true);
  window.addEventListener('resize', layout);
  new ResizeObserver(layout).observe($('#stage'));
  layout();
}
function layout() {
  const pr = pixelRatios();
  if (app.renderer) {
    if (Math.abs(app.renderer.resolution - pr.pixi) > 1e-3) app.renderer.resolution = pr.pixi;
    app.resize(); // Pixi ne suit que la fenêtre : on le recale aussi sur la zone de jeu
  }
  const el = $('#stage');
  const w = el.clientWidth;
  const h = el.clientHeight;
  const s = Math.min(w / W, h / H);
  const ox = (w - W * s) / 2;
  const oy = (h - H * s) / 2;
  world.scale.set(s);
  world.position.set(ox, oy);
  hudInner.style.transform = `translate(${ox}px, ${oy}px) scale(${s})`;
  stage3d?.layout(w, h, ox, oy, s, pr.three);
}

function updateRenderButton() {
  const b = $('#render-mode');
  b.textContent = renderMode === '3d' ? '3D' : '2D';
  b.title = stage3d ? `Rendu ${renderMode.toUpperCase()} — cliquer pour passer en ${renderMode === '3d' ? '2D' : '3D'}` : `3D indisponible sur cet appareil : rendu 2D${stage3dError ? ` (${stage3dError})` : ''}`;
  (b as HTMLButtonElement).disabled = !stage3d;
}

function setRenderMode(m: RenderMode) {
  if (!stage3d) m = '2d';
  renderMode = m;
  localStorage.setItem('casinholic-render', m);
  updateRenderButton();
  // reconstruit la scène en cours avec l'autre moteur
  const g = sceneGame;
  sceneGame = null;
  if (state) render();
  else setScene(g);
}

/**
 * Hors mini-jeu (salon, règles, événements, fin de soirée), les canevas 2D et 3D sont vides : on arrête leur boucle
 * de rendu et on les masque. Sinon ils renvoyaient une image vide 30 à 60 fois par seconde, ce qui forçait le
 * navigateur à recomposer tout l'écran à chaque fois (l'écran des règles tombait à 8 images/s sur une petite TV).
 * Au retour d'un jeu, les canevas réapparaissent après la première image dessinée (voir la boucle).
 */
function pauseCanvases(idle: boolean) {
  if (idle) $('#app').classList.add('no-scene');
  if (!app.renderer) return; // Pixi pas encore prêt : initPixi s'en charge
  if (idle) app.ticker.stop();
  else app.ticker.start();
}

function setScene(game: GameId | null) {
  if (game === sceneGame) return;
  scene?.destroy();
  scene = null;
  sceneGame = game;
  world.removeChildren();
  hudInner.innerHTML = '';
  pauseCanvases(!game);
  if (!game) return;
  const ctx = { player: (id: string) => players.get(id) };
  // la 3D n'est utilisée que si Pixi ET le moteur 3D sont prêts
  const use3d = renderMode === '3d' && !!stage3d;
  const Ctor = use3d
    ? { roulette: Roulette3DScene, slots: Slots3DScene, bouchon: Bouchon3DScene, course: Course3DScene, blackjack: Blackjack3DScene, sicbo: SicBo3DScene, pachinko: Pachinko3DScene, guichet: Guichet3DScene, bar: Bar3DScene }[game]
    : { roulette: RouletteScene, slots: SlotsScene, bouchon: BouchonScene, course: CourseScene, blackjack: BlackjackScene, sicbo: SicBoScene, pachinko: PachinkoScene, guichet: GuichetScene, bar: BarScene }[game];
  scene = new Ctor(ctx, hudInner);
  world.addChild(scene.root);
  if (location.port === "5173") Object.assign(window as any, { __scene: scene, __gsap: gsap }); // inspection en dev (vite)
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
  applySoft(!!s.settings?.soft, $('#app'));
  render();
});
socket.on('toast', (t: { text: string }) => toast(t.text));
// messages temps réel d'un jeu (ex. molette du pachinko) sans état complet
socket.on('live', (d: any) => (scene as any)?.onLive?.(d));

const act = (type: string, data: any = {}) => socket.emit('host:action', { type, data });

// ------------------------------------------------------------ rendu général
// Le serveur envoie l'état plusieurs fois par seconde. Réécrire un bloc à l'identique oblige quand même le navigateur
// à le redessiner (barre du haut, barre latérale, réglages…) : sur une petite TV, ça suffisait à faire chuter les
// images/s sur tous les écrans. On n'écrit donc que ce qui a changé.
const lastHtml = new WeakMap<Element, string>();
/** Remplace le contenu si (et seulement si) il a changé. Renvoie true si on a réécrit. */
function setHtml(el: Element, html: string) {
  if (lastHtml.get(el) === html) return false;
  lastHtml.set(el, html);
  el.innerHTML = html;
  return true;
}
function setText(el: Element, text: string) {
  if (el.textContent !== text) el.textContent = text;
}
const ambience = createAmbience($('#stage'), { eco, lite });
function render() {
  const s = state;
  $('#app').classList.toggle('lobby', s.mode === 'lobby');
  ambience.setActive(s.mode === 'lobby');
  setText($('#room-chip'), s.code);
  $('#skip').classList.toggle('hidden', !s.skippable);
  const t = s.table;
  setHtml($('#table-info'), t && s.mode !== 'lobby' && s.mode !== 'final'
    ? `Table <b>${t.index + 1}/${t.total}</b> · ${t.icon} <b>${t.name}</b>${t.happyHour ? '<span class="hh">HAPPY HOUR ×2</span>' : ''}`
    : s.mode === 'lobby' ? 'En attente des joueurs…' : 'Fin de soirée');
  renderSidebar();
  const showGame = s.game && ['game', 'distribution', 'tableEnd'].includes(s.mode);
  setScene(showGame ? s.game.id : null);
  if (showGame && scene) scene.update(s);
  const hudOp = s.mode === 'game' ? '1' : '0.25';
  if ($('#hud').style.opacity !== hudOp) $('#hud').style.opacity = hudOp;
  renderOverlay();
  requestAnimationFrame(fitOverlay);
}

// ------------------------------------------------------------ QR code pour rejoindre (salon + pendant la soirée)
const isLocal = () => ['localhost', '127.0.0.1'].includes(location.hostname);
function joinUrl() {
  if (!selectedIp) selectedIp = ips[0] ?? location.hostname;
  const host = isLocal() ? `${selectedIp}${location.port ? ':' + location.port : ''}` : location.host;
  return `${location.protocol}//${host}/play/?room=${state.code}`;
}
const qrCache = new Map<string, string>();
async function qrFor(url: string) {
  if (!qrCache.has(url)) qrCache.set(url, await QRCode.toDataURL(url, { margin: 1, width: 520, color: { dark: '#06180f', light: '#ffffff' } }));
  return qrCache.get(url)!;
}
async function fillSideQr() {
  const img = document.getElementById('side-qr') as HTMLImageElement | null;
  if (!img) return;
  const url = joinUrl();
  img.src = await qrFor(url);
}
function showBigQr() {
  const url = joinUrl();
  const el = document.createElement('div');
  el.className = 'qr-modal';
  el.innerHTML = `<div class="panel"><h2 class="gold">Rejoins la table</h2><img alt="QR" /><div class="code">${state.code}</div><div class="url">${esc(url)}</div><div class="hint">Touche n’importe où pour fermer</div></div>`;
  el.onclick = () => el.remove();
  document.body.appendChild(el);
  qrFor(url).then((d) => ((el.querySelector('img') as HTMLImageElement).src = d));
}

function renderSidebar() {
  const s = state;
  if (s.mode === 'lobby') return void setHtml($('#sidebar'), '');
  const soft = !!s.settings.soft;
  const list = soft ? [...s.players].sort((a, b) => b.chips - a.chips) : [...s.players].sort((a, b) => b.toDrink + b.culSecToDrink * 5 - (a.toDrink + a.culSecToDrink * 5));
  const changed = setHtml(
    $('#sidebar'),
    `<div class="side-title">${soft ? 'CLASSEMENT · JETONS' : 'À BOIRE MAINTENANT'}</div>` +
    list
      .map((p: any) => {
        if (soft)
          return `<div class="pcard ${p.connected ? '' : 'off'}" style="--c:${p.color}">
          <div class="av">${avatarHtml(p.avatar, p.color, 40)}</div>
          <div><div class="nm">${esc(p.name)}</div><div class="sub">${p.stats.wins} paris gagnés</div></div>
          <div class="badges"><span class="badge chips ${p.chips < 0 ? 'neg' : ''}">${p.chips} 💰</span></div></div>`;
        const badges = [
          p.toDrink ? `<span class="badge drink">🍺 ${p.toDrink}</span>` : '',
          p.culSecToDrink ? `<span class="badge culsec">🥃 ${p.culSecToDrink}</span>` : '',
          p.toGive ? `<span class="badge give">→ ${p.toGive}</span>` : '',
          p.culSecToGive ? `<span class="badge give">→ 🥃${p.culSecToGive}</span>` : '',
          p.shield ? `<span class="badge">🛡️${p.shield}</span>` : '',
          p.immune ? `<span class="badge">👑</span>` : '',
        ].join('');
        return `<div class="pcard ${p.connected ? '' : 'off'}" style="--c:${p.color}">
          <div class="av">${avatarHtml(p.avatar, p.color, 40)}</div>
          <div><div class="nm">${esc(p.name)}</div><div class="sub">${p.stats.drunk} bues · ${p.stats.given} données</div></div>
          <div class="badges">${badges}</div></div>`;
      })
      .join('') +
    `<div class="side-qr" id="side-qr-box" tabindex="0" title="Agrandir le QR code"><img id="side-qr" alt="QR code" /><div>Rejoindre en cours de route<br><b>${s.code}</b> · touche pour agrandir</div></div>`,
  );
  if (!changed) return;
  fillSideQr();
  $('#side-qr-box').onclick = showBigQr;
  $('#side-qr-box').onkeydown = (e) => (e.key === 'Enter' || e.key === ' ') && showBigQr();
}

/**
 * Fenêtre du dessus (salon, distribution, fin de soirée…) : si elle ne tient pas en hauteur ou en largeur
 * dans la zone de jeu, on la réduit d'un cran au lieu de la couper.
 */
let fitKey = '';
let fitEl: Element | null = null;
function fitOverlay() {
  const ov = $('#overlay');
  const el = ov.firstElementChild as HTMLElement | null;
  if (!el) return;
  // déjà ajustée pour ce contenu et cette taille : on ne remesure pas (remesurer force un recalcul de la page)
  const key = `${ov.clientWidth}x${ov.clientHeight}:${el.innerHTML.length}`;
  if (el === fitEl && key === fitKey) return;
  fitEl = el;
  fitKey = key;
  el.style.zoom = '1';
  const ratio = Math.min(1, (ov.clientHeight - 16) / el.scrollHeight, (ov.clientWidth - 16) / el.scrollWidth);
  if (ratio < 0.999) el.style.zoom = String(Math.max(0.5, Math.floor(ratio * 100) / 100));
}
new ResizeObserver(() => requestAnimationFrame(fitOverlay)).observe($('#overlay'));
new MutationObserver(() => requestAnimationFrame(fitOverlay)).observe($('#overlay'), { childList: true });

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
  if (key === overlayKey) {
    if (s.mode === 'intro') updateIntroReady();
    return;
  }
  const prevMode = overlayKey.slice(0, 4);
  overlayKey = key;

  if (s.mode === 'game') return void (ov.innerHTML = '');
  if (s.mode === 'intro') return renderIntro();
  if (s.mode === 'event') {
    const e = s.event;
    const target = e.target ? players.get(e.target) : null;
    ov.innerHTML = `<div class="intro panel" style="padding:50px 70px">
      <div class="step">Événement</div><div class="icon">${e.icon}</div><h1 class="pink" style="color:var(--pink)">${e.title}</h1><p>${e.text}</p>
      ${target ? `<p style="font-size:42px;margin-top:20px">${avatarHtml(target.avatar, target.color, 64)} <b style="color:${target.color}">${esc(target.name)}</b></p>` : ''}</div>`;
    gsap.from('.intro', { scale: 0.3, opacity: 0, duration: 0.6, ease: 'back.out(1.6)' });
    sfx.bigWin();
    return;
  }
  if (s.mode === 'distribution') return renderDistribution(prevMode !== 'dist');
  if (s.mode === 'tableEnd') return renderBoard(`Fin de la table ${s.table.index + 1}`, false);
  if (s.mode === 'final') return renderFinal();
}

// ------------------------------------------------------------ explication des règles
let introTimer: ReturnType<typeof setInterval> | null = null;
let introStep = 0;

function renderIntro() {
  const t = state.table;
  const steps = rulesFor(t.game as GameId, !!state.settings.soft);
  introStep = 0;
  $('#overlay').innerHTML = `<div class="intro2 panel">
    <div class="i2-head"><div class="icon">${t.icon}</div><div><div class="step">Table ${t.index + 1} / ${t.total} · ${t.rounds} ${GAME_INFO[t.game as GameId].unit}</div><h1>${t.name}</h1></div>
      ${t.happyHour ? '<div class="hh-banner">🍹 HAPPY HOUR : GAINS ×2</div>' : ''}</div>
    <div class="i2-slides">${steps.map((st, i) => `<div class="i2-slide" data-i="${i}"><div class="i2-title"><span class="n">${i + 1}</span>${st.icon} ${st.title}</div>${st.visual}<div class="i2-text">${st.short}</div></div>`).join('')}</div>
    <div class="i2-dots">${steps.map((_, i) => `<span data-i="${i}"></span>`).join('')}</div>
    <div class="i2-ready" id="i2-ready"></div></div>`;
  gsap.from('.intro2', { y: 60, opacity: 0, duration: 0.5, ease: 'back.out(1.5)' });
  gsap.from('.intro2 .icon', { scale: 0, rotation: -180, duration: 0.8, ease: 'back.out(1.7)' });
  showIntroStep(0);
  if (introTimer) clearInterval(introTimer);
  introTimer = setInterval(() => {
    if (state?.mode !== 'intro' || !document.querySelector('.intro2')) {
      clearInterval(introTimer!);
      introTimer = null;
      return;
    }
    showIntroStep((introStep + 1) % steps.length);
  }, 7000);
  updateIntroReady();
  sfx.fanfare();
}

function showIntroStep(i: number) {
  introStep = i;
  document.querySelectorAll('.i2-slide').forEach((el) => el.classList.toggle('on', Number((el as HTMLElement).dataset.i) === i));
  document.querySelectorAll('.i2-dots span').forEach((el) => el.classList.toggle('on', Number((el as HTMLElement).dataset.i) <= i));
  if (i > 0) sfx.whoosh();
}

function updateIntroReady() {
  const el = document.getElementById('i2-ready');
  if (!el || state.mode !== 'intro') return;
  const connected = state.players.filter((p: any) => p.connected);
  const ready = new Set(state.ready ?? []);
  setHtml(el, `<div class="lbl">Appuie sur <b>PRÊT</b> sur ton téléphone · <b>${connected.filter((p: any) => ready.has(p.id)).length} / ${connected.length}</b> · le jeu démarre quand tout le monde est prêt</div>
    <div class="who">${connected.map((p: any) => `<div class="rd ${ready.has(p.id) ? 'ok' : ''}">${avatarHtml(p.avatar, p.color, 54)}<span>${esc(p.name)}</span></div>`).join('')}</div>`);
}

function tag(id: string, big = false) {
  const p = players.get(id);
  if (!p) return '?';
  return `<span style="color:${p.color};display:inline-flex;align-items:center;gap:6px;${big ? 'font-size:28px' : ''}">${avatarHtml(p.avatar, p.color, big ? 36 : 26)} ${esc(p.name)}</span>`;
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
      <div class="reveal-giver"><div class="av">${avatarHtml(p?.avatar, p?.color, 110)}</div><div class="nm" style="color:${p?.color}">${esc(p?.name ?? '')}</div><div class="subtitle">distribue ${g.sips} gorgées${g.culsec ? ' et ' + g.culsec + ' cul sec' : ''}</div></div>
      <div class="flows">${mine.map(flowHtml).join('')}</div>`;
    sfx.whoosh();
  } else {
    if (d.pigeon) {
      const p = players.get(d.pigeon.id);
      body = `<div class="pigeon"><div class="av">${avatarHtml(p?.avatar, p?.color, 130)}</div><h1>LE PIGEON</h1><div style="font-size:40px;color:${p?.color};font-weight:800">${esc(p?.name ?? '')}</div><div class="subtitle" style="font-size:28px">reçoit ${d.pigeon.sips} gorgées au total 🐦</div></div>`;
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
  if (state.settings.soft) return renderSoftBoard(title);
  const list = [...state.players].sort((a: any, b: any) => b.stats.drunk - a.stats.drunk);
  $('#overlay').innerHTML = `<div class="board panel"><h1>${title}</h1>
    <div class="rank-row rank-head"><span></span><span></span><span></span><span class="stat">BUES</span><span class="stat">DONNÉES</span><span class="stat">MISÉES</span></div>
    ${list.map((p: any, i: number) => `<div class="rank-row" style="--c:${p.color};animation:slidein .4s ${i * 0.08}s both"><span class="pos">${i + 1}</span><span class="av">${avatarHtml(p.avatar, p.color, 40)}</span><b>${esc(p.name)}</b>
      <span class="stat"><b>${p.stats.drunk}</b>${p.stats.culsecReceived ? ` <small>+${p.stats.culsecReceived} 🥃</small>` : ''}</span><span class="stat">${p.stats.given}</span><span class="stat">${p.stats.staked}</span></div>`).join('')}
    ${withActions ? '' : '<div class="subtitle" style="text-align:center;color:var(--muted);margin-top:10px">Pensez à boire ce que vous devez ! 🍺</div>'}</div>`;
}

/** Mode soft : classement au total de jetons. */
function softRows(list: any[]) {
  return list
    .map((p: any, i: number) => `<div class="rank-row" style="--c:${p.color};animation:slidein .4s ${i * 0.08}s both"><span class="pos">${i + 1}</span><span class="av">${avatarHtml(p.avatar, p.color, 40)}</span><b>${esc(p.name)}</b>
      <span class="stat"><b class="${p.chips < 0 ? 'neg' : ''}">${p.chips}</b><small>jetons</small></span><span class="stat">${p.stats.gained}<small>gagnés</small></span><span class="stat">${p.stats.lost}<small>perdus</small></span></div>`)
    .join('');
}
function renderSoftBoard(title: string) {
  const list = [...state.players].sort((a: any, b: any) => b.chips - a.chips);
  $('#overlay').innerHTML = `<div class="board panel"><h1>${title}</h1>${softRows(list)}
    <div class="subtitle" style="text-align:center;color:var(--muted);margin-top:10px">Classement au total de jetons 💰</div></div>`;
}

function renderFinal() {
  const f = state.final;
  const cards = f.titles
    .map((t: any, i: number) => {
      const p = players.get(t.id);
      return `<div class="title-card" style="animation-delay:${i * 0.25}s"><div class="ic">${t.icon}</div><h3>${t.title}</h3><div class="who">${avatarHtml(p?.avatar, p?.color, 40)}<b style="color:${p?.color}">${esc(p?.name ?? '')}</b></div><div class="val">${t.value} ${t.desc}</div></div>`;
    })
    .join('');
  const list = f.ranking.map((id: string) => players.get(id)).filter(Boolean);
  const champ = f.soft && list[0] ? `<div class="soft-champ">${avatarHtml(list[0].avatar, list[0].color, 64)}<div><small>Vainqueur de la soirée</small><b style="color:${list[0].color}">${esc(list[0].name)}</b><span>${list[0].chips} jetons 💰</span></div></div>` : '';
  $('#overlay').innerHTML = `<div class="board panel" style="width:min(1300px,94%)"><h1>🏆 Fin de soirée 🏆</h1>${champ}<div class="titles">${cards}</div>
    ${f.soft ? softRows(list.slice(0, 6)) : list.slice(0, 6).map((p: any, i: number) => `<div class="rank-row" style="--c:${p.color}"><span class="pos">${i + 1}</span><span class="av">${avatarHtml(p.avatar, p.color, 40)}</span><b>${esc(p.name)}</b><span class="stat"><b>${p.stats.drunk}</b><small>bues</small></span><span class="stat">${p.stats.given}<small>données</small></span><span class="stat">${p.stats.staked}<small>misées</small></span></div>`).join('')}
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
  const local = isLocal();
  const url = joinUrl();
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
      <div class="panel players-card"><div class="hero-logo" id="hero-logo"></div><div class="players-grid" id="pgrid"></div></div>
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
  setText($('#join-url'), url);
  const qr = $('#qr') as HTMLImageElement;
  if (qr.dataset.url !== url) {
    qr.dataset.url = url;
    qr.src = await qrFor(url);
  }
  const gridChanged = setHtml($('#pgrid'), s.players.length
    ? s.players.map((p: any) => `<div class="pbig ${p.connected ? '' : 'off'}" style="--c:${p.color};${p.connected ? '' : 'opacity:.4'}"><button class="kick" data-kick="${p.id}">✕</button><div class="av">${avatarHtml(p.avatar, p.color, 84)}</div><div class="nm" style="color:${p.color}">${esc(p.name)}</div></div>`).join('')
    : '<div class="empty">Personne pour le moment…<br>Utilisez le QR code pour vous connecter ! 📱</div>');
  if (gridChanged) document.querySelectorAll('[data-kick]').forEach((b) => ((b as HTMLElement).onclick = () => act('host:kick', { id: (b as HTMLElement).dataset.kick })));
  renderSettings();
}

function renderSettings() {
  const st = state.settings;
  const el = $('#settings');
  const focused = document.activeElement as HTMLElement | null;
  if (focused && el.contains(focused) && focused.tagName === 'INPUT' && focused.getAttribute('type') === 'number') return;
  const soft = !!st.soft;
  const html = `<h2 class="gold">La soirée</h2>
    <div class="seg mode-seg" data-nosoft><button data-mode="classic" class="${soft ? '' : 'on'}">🍺 Classique<br><small>on boit, on distribue</small></button><button data-mode="soft" class="${soft ? 'on' : ''}">💰 Soft<br><small>sans alcool, aux jetons</small></button></div>
    <div class="games-list">${st.tables.map((t: any) => `<div class="set-row ${t.enabled ? '' : 'off'}"><span class="ic">${GAME_INFO[t.game as GameId].icon}</span>
      <span class="lbl">${GAME_INFO[t.game as GameId].name}<small>${GAME_INFO[t.game as GameId].unit}</small></span>
      <input type="number" min="1" max="20" value="${t.rounds}" data-rounds="${t.game}" />
      <input type="checkbox" ${t.enabled ? 'checked' : ''} data-enable="${t.game}" /></div>`).join('')}</div>
    ${soft ? `<div class="soft-note">💰 Chacun démarre avec ${SOFT_START} jetons et joue pour soi : on gagne et on perd des jetons, personne ne donne rien aux autres. Pas d’événements surprise. La machine à sous ferme la soirée (le 777 vole le 1er du classement). Classement au total de jetons.</div>` : `<div><div style="margin-bottom:6px;font-weight:600">Intensité</div><div class="seg">${INTENSITIES.map((i) => `<button data-int="${i.id}" class="${st.intensity === i.id ? 'on' : ''}">${i.label}<br><small>×${i.mult}</small></button>`).join('')}</div></div>
    <div class="set-row"><span class="ic">🎲</span><span class="lbl">Événements surprise<small>Happy Hour, Tournée, Vengeance…</small></span><input type="checkbox" ${st.events ? 'checked' : ''} id="ev" /></div>`}
    <button class="big-btn" id="start" ${state.players.filter((p: any) => p.connected).length < 2 ? 'disabled' : ''}>Lancer la soirée</button>
    <div style="text-align:center;color:var(--muted);font-size:13px">2 joueurs minimum${soft ? '' : ' · L’abus d’alcool est dangereux, buvez de l’eau entre les tables 💧'}</div>`;
  if (!setHtml(el, html)) return; // rien de changé : on garde les éléments (et leurs écouteurs) en place
  const send = () => {
    const tables = st.tables.map((t: any) => ({
      game: t.game,
      rounds: Number((el.querySelector(`[data-rounds="${t.game}"]`) as HTMLInputElement).value),
      enabled: (el.querySelector(`[data-enable="${t.game}"]`) as HTMLInputElement).checked,
    }));
    const ev = document.getElementById('ev') as HTMLInputElement | null;
    act('host:settings', ev ? { tables, events: ev.checked } : { tables });
  };
  el.querySelectorAll('input').forEach((i) => (i.onchange = send));
  el.querySelectorAll('[data-mode]').forEach((b) => ((b as HTMLElement).onclick = () => act('host:settings', { soft: (b as HTMLElement).dataset.mode === 'soft' })));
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
// ------------------------------------------------------------ taille de l'affichage (auto + A− / A+)
// L'interface est dessinée pour un écran de référence de 1600×900 pixels CSS. Au lancement et à chaque
// redimensionnement, on calcule le zoom qui la fait tenir (largeur ET hauteur) : portable, TV 1080p en densité 2,
// projecteur, écran 4K… Les boutons A− / A+ ajoutent un réglage personnel (mémorisé) par-dessus.
const REF_W = 1600;
const REF_H = 900;
const ADJ_KEY = 'casinholic-zoom-adj';
localStorage.removeItem('casinholic-zoom'); // ancien réglage absolu, remplacé par l'ajustement relatif
let zoomAdj = Number(localStorage.getItem(ADJ_KEY)) || 1;
function autoZoom() {
  const fit = Math.min(window.innerWidth / REF_W, window.innerHeight / REF_H);
  return Math.min(1.6, Math.max(0.45, fit));
}
function applyZoom() {
  zoom = Math.min(2, Math.max(0.35, Math.round(autoZoom() * zoomAdj * 100) / 100));
  document.documentElement.style.setProperty('--z', String(zoom));
  $('#zoom-val').textContent = `${Math.round(zoomAdj * 100)}%`;
  $('#zoom-val').title = `Taille ajustée de ${Math.round(zoomAdj * 100)} % (zoom réel ${Math.round(zoom * 100)} %)`;
  updateNarrow();
  layout();
}
/** Largeur réellement disponible pour l'interface (en tenant compte du zoom). */
function updateNarrow() {
  document.documentElement.classList.toggle('narrow', window.innerWidth / zoom < 1250);
}
let zoomRaf = 0;
window.addEventListener('resize', () => {
  cancelAnimationFrame(zoomRaf);
  zoomRaf = requestAnimationFrame(applyZoom);
});
applyZoom();
const setAdj = (d: number) => {
  zoomAdj = Math.min(1.6, Math.max(0.6, Math.round((zoomAdj + d) * 20) / 20));
  localStorage.setItem(ADJ_KEY, String(zoomAdj));
  applyZoom();
};
$('#zoom-out').onclick = () => setAdj(-0.05);
$('#zoom-in').onclick = () => setAdj(0.05);
$('#render-mode').onclick = () => setRenderMode(renderMode === '3d' ? '2d' : '3d');
const qb = $('#quality');
const Q_NEXT: Record<Quality, Quality> = { hd: 'eco', eco: 'lite', lite: 'hd' };
const Q_LABEL: Record<Quality, string> = { hd: 'HD', eco: 'ÉCO', lite: 'LÉGER' };
qb.textContent = Q_LABEL[quality];
qb.title = {
  hd: 'Qualité HD — cliquer pour passer en éco (petite TV, boîtier)',
  eco: 'Qualité éco (fluide sur petite TV) — cliquer pour passer en léger',
  lite: 'Qualité légère (TV peu puissante : moins de pixels, décors figés) — cliquer pour passer en HD',
}[quality];
// l'anticrénelage se choisit à la création du contexte WebGL : on recharge (la partie reprend toute seule)
qb.onclick = () => {
  localStorage.setItem(QUALITY_KEY, Q_NEXT[quality]);
  location.reload();
};
// compteur de diagnostic (?diag, ou ↑ ↑ ↓ ↓ à la télécommande)
const expCss = document.createElement('style');
const cssExp = (name: string, css: string, extra?: (on: boolean) => void) => ({
  name,
  on: () => { expCss.textContent = css; document.head.appendChild(expCss); extra?.(true); },
  off: () => { expCss.remove(); extra?.(false); },
});
setupDiag(() => {
  if (prof.frames >= 10) {
    const k = 1 / prof.frames;
    profShown = { tick: prof.tick * k, r3d: prof.r3d * k, pixi: prof.pixi * k };
    prof.tick = prof.r3d = prof.pixi = prof.frames = 0;
  }
  const ri = stage3d?.renderer.info;
  const c3 = document.querySelector('#canvas3d canvas') as HTMLCanvasElement | null;
  const cp = app.renderer ? (app.canvas as HTMLCanvasElement) : undefined; // avant l'init de Pixi, ses accesseurs lèvent une erreur
  const chrome = navigator.userAgent.match(/Chrome\/(\d+)/)?.[1] ?? '?';
  return {
    'FPS 3D': autoRes.fps ? autoRes.fps.toFixed(1) + ` (cible ${eco ? 30 : 60})` : '— (pas de scène 3D affichée)',
    Rendu: `${renderMode.toUpperCase()}${stage3d ? '' : ' (3D indisponible)'} · qualité ${Q_LABEL[quality]}${localStorage.getItem(QUALITY_KEY) ? '' : ' (auto)'}`,
    'Calcul/img': `${(profShown.tick + profShown.r3d + profShown.pixi).toFixed(1)} ms (jeu ${profShown.tick.toFixed(1)} · 3D ${profShown.r3d.toFixed(1)} · 2D ${profShown.pixi.toFixed(1)})`,
    'Scène 3D': ri ? `${ri.render.calls} dessins · ${Math.round(ri.render.triangles / 1000)}k triangles · ${ri.memory.textures} textures` : '—',
    Textures: texturesBaked() ? `bitmap (${texturesBaked()} converties)` : 'SVG d’origine',
    'Rés. 3D': c3 ? `${c3.width}×${c3.height} px (échelle auto ${Math.round(autoRes.scale * 100)} %)` : '—',
    'Rés. 2D': cp ? `${cp.width}×${cp.height} px` : '—',
    Écran: `${innerWidth}×${innerHeight} CSS · DPR ${devicePixelRatio}${lowRes ? ' · affichage 540p' : ''} · zoom ${zoom.toFixed(2)} · ${screen.width}×${screen.height}`,
    GPU: `${gpu.renderer} · WebGL ${gpu.webgl}${gpu.weak ? ' · faible' : ''}`,
    Appareil: `${navigator.hardwareConcurrency || '?'} cœurs · ${(navigator as any).deviceMemory ?? '?'} Go · Chrome ${chrome}${isTvApp ? ' · appli TV' : ''}`,
  };
}, [
  { name: 'normal' },
  cssExp('sans fond de feutre', '#app{background:#0b3a22 !important}'),
  cssExp('sans 2D (Pixi)', '#canvas{display:none !important}', (on) => (world.renderable = !on)),
  cssExp('sans 3D', '#canvas3d{display:none !important}', (on) => (skip3d = on)),
  cssExp('sans interface (HUD, barres)', '#hud,#topbar,#sidebar,#overlay{visibility:hidden !important}'),
  { name: 'textures SVG d’origine', on: () => setTextureMode('svg'), off: () => setTextureMode('bitmap') },
  { name: 'sans textures (cuir, feutre)', on: () => setTextureMode('aucune'), off: () => setTextureMode('bitmap') },
  cssExp('2D et 3D seules', '#app{background:#0b3a22 !important}#hud,#topbar,#sidebar,#overlay{visibility:hidden !important}'),
]);
// ---- volumes (musique d'ambiance / effets), mémorisés sur cet écran
const VOL_KEY = 'casinholic-volumes';
const vols: { mus: number; sfx: number; musOff: boolean; sfxOff: boolean } = { mus: 30, sfx: 100, musOff: false, sfxOff: false, ...JSON.parse(localStorage.getItem(VOL_KEY) ?? '{}') };
function applyVolumes() {
  localStorage.setItem(VOL_KEY, JSON.stringify(vols));
  setMusicVolume(vols.musOff ? 0 : musicGain(vols.mus));
  setSfxVolume(vols.sfxOff ? 0 : Math.pow(vols.sfx / 100, 2));
  $('#mus-val').textContent = vols.musOff || !vols.mus ? '🎵 coupée' : `🎵 ${vols.mus}%`;
  $('#sfx-val').textContent = vols.sfxOff || !vols.sfx ? '🔕 coupés' : `🔔 ${vols.sfx}%`;
}
const bump = (k: 'mus' | 'sfx', d: number) => () => {
  unlockAudio();
  startMusic();
  vols[k] = Math.max(0, Math.min(100, vols[k] + d));
  vols[k === 'mus' ? 'musOff' : 'sfxOff'] = false;
  applyVolumes();
  if (k === 'sfx') sfx.coin(); // aperçu du niveau
};
$('#mus-down').onclick = bump('mus', -10);
$('#mus-up').onclick = bump('mus', 10);
$('#sfx-down').onclick = bump('sfx', -10);
$('#sfx-up').onclick = bump('sfx', 10);
$('#mus-val').onclick = () => {
  startMusic();
  vols.musOff = !vols.musOff;
  applyVolumes();
};
$('#sfx-val').onclick = () => {
  unlockAudio();
  vols.sfxOff = !vols.sfxOff;
  applyVolumes();
};
applyVolumes();
// la musique démarre au premier geste (règle des navigateurs) ; l'appli TV l'autorise d'emblée
// tentative dès le chargement : toujours acceptée dans l'appli TV, et souvent dans Chrome (site sur lequel on a déjà
// écouté du son). Si le navigateur refuse, elle repart au premier geste (clic, touche de clavier ou de télécommande).
startMusic();
for (const ev of ['pointerdown', 'keydown', 'touchstart']) document.addEventListener(ev, () => startMusic(), { capture: true, passive: true });
document.addEventListener('visibilitychange', () => pauseMusic(document.hidden && isTvApp));
$('#fullscreen').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen());
document.addEventListener('pointerdown', unlockAudio, { once: false });
// Télécommande (Android TV, clavier) : une touche suffit pour activer le son,
// et les flèches déplacent le focus entre les boutons (OK / Entrée pour cliquer).
document.addEventListener('keydown', unlockAudio);
if (isTvApp) document.documentElement.classList.add('tv-app');

mountLogo($('#logo'));
initPixi();
initGoldText();
