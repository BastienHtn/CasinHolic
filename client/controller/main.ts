import { io } from 'socket.io-client';
import { mountLogo } from '../shared/logo.ts';
import { AVATAR_IDS, AVATAR_NAMES, DREAM_TEAM_PREFIX, avatarHtml, isAvatarId } from '../../shared/avatars.ts';
import { rulesFor } from '../shared/rules.ts';
import { BETS, GAME_INFO, HORSES, LIMITS, numberColor, payoutLabel, type GameId } from '../../shared/game-data.ts';
import { SICBO_BETS, diceTotal, isTriple } from '../../shared/sicbo.ts';
import { PACHI } from '../../shared/pachinko.ts';
import { diceHtml, dieHtml } from '../shared/die.ts';
import { applySoft } from '../shared/soft.ts';
import { BILLS, BOTTLES, QUICK_PRIZE, billsTotal, bottle } from '../../shared/quick.ts';
import { billHtml, bundleHtml, glassHtml } from '../shared/quick-html.ts';
import { watchBuild } from '../shared/build.ts';

const $ = (sel: string) => document.querySelector(sel) as HTMLElement;
const main = $('#main');
const esc = (s: string) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const params = new URLSearchParams(location.search);
let code = (params.get('room') ?? localStorage.getItem('casinholic-last-room') ?? '').toUpperCase();
let state: any = null;
let joined = false;
let joinError = '';
let endsAtLocal = 0;
let screenKey = '';
let live: (() => void) | null = null;

// état local de l'interface
const ui = {
  avatar: (() => {
    const a = localStorage.getItem('casinholic-avatar') ?? '';
    return isAvatarId(a) || a.startsWith(DREAM_TEAM_PREFIX) ? a : AVATAR_IDS[Math.floor(Math.random() * AVATAR_IDS.length)];
  })() as string,
  photo: localStorage.getItem('casinholic-photo') ?? '',
  usePhoto: localStorage.getItem('casinholic-use-photo') === '1',
  editAvatar: false,
  name: localStorage.getItem('casinholic-name') ?? '',
  tab: 'simples',
  amount: 1,
  horse: -1,
  horseAmount: 1,
  bouchonBet: 1,
  risingStart: 0,
  risingRound: -1,
  pulled: false,
  courseRound: -1,
  sbTab: 'simples',
  sbAmount: 1,
  pachiPower: 0.5,
  pachiT0: 0,
  quickRound: '',
  ruleSlide: 0,
  bills: [] as number[],
  barLayers: [] as string[],
  barWrong: false,
  barOrder: [] as string[],
};

// ------------------------------------------------------------ mise à l'échelle
// L'interface est dessinée pour un téléphone de ~400×760 px CSS. Sur un petit écran (ou une fenêtre de navigateur
// réduite par les barres d'adresse), on réduit tout d'un bloc ; sur une grande tablette on agrandit un peu.
let pz = 1;
/** Pari perdu en mode alcool : on ne boit pas sa mise. */
const LOST_FREE = '<div class="verdict l">Perdu… mais rien à boire 😮‍💨</div>';
/** Mode alcool (roulette, sic bo) : un seul pari de 1 par tour. */
const FIXED_HINT = '<p class="center muted" style="margin:8px 0 0">UN seul pari par tour (mise 1) : touche une autre case pour changer.<br>Gagné = la cote · perdu = rien</p>';

// Hauteur de référence STABLE : les barres d'adresse (en haut ou en bas, ex. Safari iOS, Chrome « barre en bas »)
// apparaissent / disparaissent au défilement et le clavier réduit l'écran. On garde la plus petite hauteur vue
// avec barres affichées (le contenu tient toujours, barres visibles) et on ignore le clavier : pas de zoom qui
// saute en plein geste. On repart de zéro si la largeur change (rotation).
let baseW = 0, baseH = 0;
function fitPhone() {
  const w = window.innerWidth;
  const h = window.visualViewport?.height ?? window.innerHeight;
  if (Math.abs(w - baseW) > 40 || !baseH) [baseW, baseH] = [w, h];
  else if (h < baseH && h > baseH * 0.78) baseH = h; // barre d'adresse affichée (le clavier, lui, mange bien plus)
  const next = Math.round(Math.max(0.74, Math.min(1.2, Math.min(w / 400, baseH / 740))) * 100) / 100;
  if (next === pz && document.documentElement.style.getPropertyValue('--pz')) return;
  pz = next;
  document.documentElement.style.setProperty('--pz', String(pz));
}
fitPhone();
window.addEventListener('resize', fitPhone);
window.visualViewport?.addEventListener('resize', fitPhone);

const socket = io({ transports: ['websocket', 'polling'] });
watchBuild(socket);
const send = (type: string, data: any = {}) => socket.emit('player:action', { type, data });
const tokenKey = () => `casinholic-token-${code}`;

function tryJoin(name?: string) {
  if (!code) return render();
  const token = localStorage.getItem(tokenKey()) ?? undefined;
  if (!token && !name) return render();
  socket.emit('player:join', { code, name, avatar: ui.avatar, photo: ui.usePhoto && ui.photo ? ui.photo : undefined, token }, (r: any) => {
    if (!r.ok) {
      if (token) {
        localStorage.removeItem(tokenKey());
        if (name) return tryJoin(name);
      }
      joinError = r.error;
      joined = false;
      return render();
    }
    joined = true;
    joinError = '';
    localStorage.setItem(tokenKey(), r.token);
    localStorage.setItem('casinholic-last-room', r.code);
    history.replaceState(null, '', `?room=${r.code}`);
    requestWakeLock();
  });
}

socket.on('connect', () => tryJoin());
socket.on('state', (s: any) => {
  if ((window as any).__frozen) return; // inspection en dev : écran figé
  state = s;
  endsAtLocal = s.endsAt ? Date.now() + (s.endsAt - s.now) : 0;
  applySoft(!!s.soft);
  render();
  // dev (vite) : on garde un exemple de chaque écran pour pouvoir les réafficher à toutes les tailles
  if (location.port === '5173') {
    const w = window as any;
    const g = s.game;
    const k = s.mode === 'game' && g ? `${g.id}:${g.phase}${g.isActive ? ':moi' : ''}` : s.mode;
    (w.__snaps ??= {})[k] = JSON.parse(JSON.stringify(s));
    w.__show = (st: any) => {
      w.__frozen = true;
      state = st;
      screenKey = '';
      render();
    };
  }
});
socket.on('kicked', () => {
  localStorage.removeItem(tokenKey());
  joined = false;
  state = null;
  joinError = 'Tu as été retiré de la table.';
  render();
});
socket.on('fx', (f: any) => {
  const vib = (p: number | number[]) => navigator.vibrate?.(p);
  const flash = (cls: string) => {
    const el = $('#flash');
    el.className = '';
    void el.offsetWidth;
    el.className = cls;
  };
  if (f.kind === 'win') (vib([60, 40, 60, 40, 120]), flash('win'));
  if (f.kind === 'lose') (vib([400]), flash('lose'));
  if (f.kind === 'pop') (vib([700]), flash('pop'));
  if (f.kind === 'buzz') vib(f.pattern ?? [80]);
  if (f.kind === 'bar') onBarFx(!!f.ok, Number(f.n));
});

// ------------------------------------------------------------ wake lock
let wakeLock: any = null;
async function requestWakeLock() {
  try {
    if ('wakeLock' in navigator && !wakeLock) {
      wakeLock = await (navigator as any).wakeLock.request('screen');
      wakeLock.addEventListener('release', () => (wakeLock = null));
    }
  } catch {}
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    requestWakeLock();
    if (!socket.connected) socket.connect();
  }
});

// ------------------------------------------------------------ rendu
interface Screen { key: string; html: () => string; bind?: () => void; live?: () => void }

function render() {
  const sc = pickScreen();
  if (sc.key !== screenKey) {
    screenKey = sc.key;
    main.innerHTML = sc.html();
    sc.bind?.();
  }
  live = sc.live ?? null;
  renderBar();
}

function renderBar() {
  const bar = $('#bar');
  const db = $('#drinkbar');
  if (!state || !joined) {
    bar.classList.add('hidden');
    db.classList.add('hidden');
    return;
  }
  const me = state.me;
  document.documentElement.style.setProperty('--c', me.color);
  bar.classList.remove('hidden');
  const t = state.table;
  bar.innerHTML = `<span class="av">${avatarHtml(me.avatar, me.color, 38)}</span><div><div class="nm">${esc(me.name)}</div><div class="sub">${t && state.mode !== 'lobby' ? `${t.icon} ${t.name}` : 'Salon ' + state.code}</div></div>
    <div class="right">${state.soft && state.mode !== 'lobby' ? `<span class="pill">${me.chips} 💰</span>` : ''}${me.shield ? `<span class="pill">🛡️${me.shield}</span>` : ''}${me.immune ? '<span class="pill">👑</span>' : ''}<span class="pill timer hidden" id="tmr"></span></div>`;
  // Rappel « à boire » : une fine bande collée sous la barre du haut, jamais par-dessus les boutons de jeu.
  // On peut continuer à jouer normalement et la valider quand on a bu.
  db.classList.add('hidden');
  const drink = me.toDrink || me.culSecToDrink;
  if (drink) {
    const parts = [me.toDrink ? `${me.toDrink} gorgée${me.toDrink > 1 ? 's' : ''}` : '', me.culSecToDrink ? `${me.culSecToDrink} cul sec` : ''].filter(Boolean).join(' + ');
    bar.insertAdjacentHTML('beforeend', `<button class="drinkrow" data-act="drank"><span>🍺 À boire : <b>${parts}</b></span><span class="ok">C’est bu ✓</span></button>`);
  }
  tickTimer();
}

function tickTimer() {
  const el = document.getElementById('tmr');
  if (!el) return;
  const show = endsAtLocal && state && ['game', 'distribution'].includes(state.mode) && !['spin', 'race', 'rising', 'double'].includes(state.game?.phase);
  el.classList.toggle('hidden', !show);
  if (!show) return;
  const left = Math.max(0, Math.ceil((endsAtLocal - Date.now()) / 1000));
  el.textContent = `${left}s`;
  el.classList.toggle('urgent', left <= 5);
}
setInterval(tickTimer, 250);
(function loop() {
  live?.();
  requestAnimationFrame(loop);
})();

function pickScreen(): Screen {
  if (!joined || !state) return joinScreen();
  const s = state;
  switch (s.mode) {
    case 'lobby':
      return {
        key: 'lobby' + s.players.map((p: any) => p.id + p.avatar).join() + ui.editAvatar,
        html: () => `<div class="center"><div style="margin:10px 0">${avatarHtml(s.me.avatar, s.me.color, 120)}</div><div class="title">Tu es à la table !</div>
          <p class="muted">La soirée commence quand l’hôte appuie sur « Lancer ». Regarde la télé 📺</p>
          ${ui.editAvatar ? avatarPicker() + '<button class="btn gold" data-act="avatar-save">Valider mon avatar</button>' : '<button class="btn" data-act="avatar-edit">🎭 Changer d’avatar</button>'}
          <div class="plist">${s.players.map((p: any) => `<span style="color:${p.color}">${avatarHtml(p.avatar, p.color, 28)} ${esc(p.name)}</span>`).join('')}</div>
          <button class="btn" data-act="leave" style="margin-top:30px;font-size:14px;opacity:.6">Changer de pseudo</button></div>`,
        bind: bindAvatarPicker,
      };
    case 'intro':
      return {
        // clé stable : le carrousel garde sa page quand quelqu'un se déclare prêt
        key: 'intro' + s.table.index,
        html: () => {
          const rules = rulesFor(s.table.game as GameId, !!s.soft);
          ui.ruleSlide = 0;
          return `<div class="center intro-head"><span class="muted">TABLE ${s.table.index + 1} / ${s.table.total}</span><span class="ih-ic">${s.table.icon}</span><span class="title">${s.table.name}</span>
            ${s.table.happyHour ? '<div class="title" style="color:var(--pink);font-size:20px">🍹 HAPPY HOUR ×2</div>' : ''}</div>
            <div class="rc" id="rc">${rules
              .map(
                (r, i) => `<section class="rc-slide"><div class="rc-step">Étape ${i + 1} / ${rules.length}</div>
                  <div class="rc-title"><span class="ic">${r.icon}</span>${r.title}</div>
                  <div class="rc-vis"><div class="rc-scale">${r.visual}</div></div>
                  <p class="rc-text">${r.short}</p></section>`,
              )
              .join('')}</div>
            <div class="rc-nav"><button class="rc-arrow" data-act="rc-prev" aria-label="Étape précédente">‹</button>
              <div class="rc-dots">${rules.map((_, i) => `<button data-act="rc-go" data-i="${i}" class="${i ? '' : 'on'}" aria-label="Étape ${i + 1}"></button>`).join('')}</div>
              <button class="rc-arrow" data-act="rc-next" aria-label="Étape suivante">›</button></div>
            <div id="intro-dyn"></div>`;
        },
        bind: () => bindCarousel(),
        live: () => introDyn(),
      };
    case 'game':
      return gameScreen();
    case 'distribution':
      return distScreen();
    case 'tableEnd':
      return {
        key: 'tableEnd' + s.table.index + JSON.stringify(s.me.stats),
        html: () => `<div class="center"><div class="title" style="margin:20px 0">Fin de la table</div></div>${statsGrid()}<p class="center muted">Regarde le classement sur la télé 📺</p>`,
      };
    case 'event':
      return {
        key: 'event' + s.event.id,
        html: () => {
          const t = s.event.target ? s.players.find((p: any) => p.id === s.event.target) : null;
          return `<div class="center" style="margin-top:40px"><div class="big-emoji">${s.event.icon}</div><div class="title" style="color:var(--pink)">${s.event.title}</div><p style="font-size:18px">${s.event.text}</p>${t ? `<div class="title" style="color:${t.color}">${avatarHtml(t.avatar, t.color, 48)} ${esc(t.name)}${t.id === s.me.id ? ' (toi !)' : ''}</div>` : ''}</div>`;
        },
      };
    case 'final':
      return {
        key: 'final',
        html: () => {
          const mine = s.final.titles.filter((t: any) => t.id === s.me.id);
          return `<div class="center"><div class="title" style="margin:16px 0">🏆 Fin de soirée</div>
            ${mine.map((t: any) => `<div class="card"><div style="font-size:50px">${t.icon}</div><div class="title" style="font-size:22px">${t.title}</div><div class="muted">${t.value} ${t.desc}</div></div>`).join('') || '<p class="muted">Aucun titre cette fois… la prochaine sera la bonne !</p>'}
            </div>${statsGrid()}<p class="center muted">${s.soft ? 'Merci d’avoir joué !' : 'Merci d’avoir joué. Buvez un grand verre d’eau 💧'}</p>`;
        },
      };
  }
  return { key: 'empty', html: () => '' };
}

function statsGrid() {
  const st = state.me.stats;
  if (state.soft) {
    const rank = [...state.players].sort((a: any, b: any) => b.chips - a.chips).findIndex((p: any) => p.id === state.me.id) + 1;
    return `<div class="stat-grid"><div><b>${state.me.chips}</b>jetons au total</div><div><b>${rank}<sup>${rank === 1 ? 'er' : 'e'}</sup></b>au classement</div><div><b>${st.gained}</b>jetons gagnés</div><div><b>${st.lost}</b>jetons perdus</div></div>`;
  }
  return `<div class="stat-grid"><div><b>${st.drunk}</b>gorgées bues</div><div><b>${st.given}</b>gorgées données</div><div><b>${st.staked}</b>gorgées misées</div><div><b>${st.culsecReceived}</b>culs secs reçus</div></div>`;
}

// ------------------------------------------------------------ règles en carrousel
let introSig = '';
/** Partie qui bouge pendant la lecture des règles : bouton prêt, joueurs prêts, compte à rebours. */
function introDyn() {
  const el = document.getElementById('intro-dyn');
  const s = state;
  if (!el || !s || s.mode !== 'intro') return;
  const me = s.ready.includes(s.me.id);
  const connected = s.players.filter((p: any) => p.connected);
  const left = Math.max(0, Math.ceil((endsAtLocal - Date.now()) / 1000));
  const sig = JSON.stringify([me, s.ready, connected.map((p: any) => p.id), left]);
  if (sig === introSig) return;
  introSig = sig;
  el.innerHTML = `<button class="btn ${me ? '' : 'gold'} ready-btn" data-act="${me ? 'unready' : 'ready'}">${me ? '✅ Prêt ! (toucher pour annuler)' : 'JE SUIS PRÊT'}</button>
    <div class="center muted intro-count">${s.ready.length} / ${connected.length} prêts${endsAtLocal ? ` · départ auto dans <b>${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}</b>` : ''}</div>
    <div class="plist">${connected.map((p: any) => `<span style="color:${p.color};opacity:${s.ready.includes(p.id) ? 1 : 0.45}">${avatarHtml(p.avatar, p.color, 26)} ${esc(p.name)}${s.ready.includes(p.id) ? ' ✓' : ''}</span>`).join('')}</div>`;
}

/** Carrousel horizontal : glisser du doigt, flèches ou points ; les illustrations s'ajustent à la largeur. */
function bindCarousel() {
  const rc = document.getElementById('rc');
  if (!rc) return;
  introSig = '';
  introDyn();
  const fit = () =>
    rc.querySelectorAll('.rc-vis').forEach((v) => {
      const inner = v.querySelector('.rc-scale') as HTMLElement;
      inner.style.transform = 'none';
      const k = Math.min(1, (v as HTMLElement).clientWidth / Math.max(1, inner.scrollWidth), 230 / Math.max(1, inner.scrollHeight));
      inner.style.transform = `scale(${k})`;
      (v as HTMLElement).style.height = `${Math.ceil(inner.scrollHeight * k) + 6}px`;
    });
  fit();
  requestAnimationFrame(fit);
  const dots = () => {
    const i = Math.round(rc.scrollLeft / Math.max(1, rc.clientWidth));
    if (i !== ui.ruleSlide) navigator.vibrate?.(8);
    ui.ruleSlide = i;
    document.querySelectorAll('.rc-dots button').forEach((d, k) => d.classList.toggle('on', k === i));
  };
  rc.addEventListener('scroll', () => requestAnimationFrame(dots), { passive: true });
  // souris / stylet : un glissé horizontal change d'étape (au doigt, le défilement natif s'en charge)
  let x0: number | null = null;
  rc.addEventListener('pointerdown', (e) => (x0 = e.pointerType === 'touch' ? null : e.clientX));
  rc.addEventListener('pointerup', (e) => {
    if (x0 == null) return;
    const dx = e.clientX - x0;
    x0 = null;
    if (Math.abs(dx) > 40) goSlide(ui.ruleSlide + (dx < 0 ? 1 : -1));
  });
  window.addEventListener('resize', fit);
}
function goSlide(i: number) {
  const rc = document.getElementById('rc');
  if (!rc) return;
  const n = rc.children.length;
  ui.ruleSlide = Math.max(0, Math.min(n - 1, i));
  rc.scrollTo({ left: ui.ruleSlide * rc.clientWidth, behavior: 'smooth' });
}

// ------------------------------------------------------------ avatars
// Catégories d'avatars, repliables. Les « Classiques » sont ouverts par défaut.
let dreamTeam: { id: string; name: string }[] = [];
const openCats = new Set<string>(['classiques']);
fetch('/api/avatars')
  .then((r) => r.json())
  .then((d) => {
    dreamTeam = Array.isArray(d?.dreamTeam) ? d.dreamTeam : [];
    if (!dreamTeam.length) return;
    // un avatar Dream Team déjà choisi : on ouvre sa catégorie
    if (ui.avatar.startsWith(DREAM_TEAM_PREFIX)) openCats.add('dreamteam');
    if (document.querySelector('.avcats')) rerenderKeepingInputs();
  })
  .catch(() => {});

function avatarCategory(id: string, title: string, list: { id: string; name: string }[], photoOn: boolean) {
  const open = openCats.has(id);
  const chosen = !photoOn && list.some((a) => a.id === ui.avatar);
  return `<div class="avcat ${open ? 'open' : ''}" data-cat="${id}">
    <button class="avcat-head" data-cat-toggle="${id}"><span class="chev">▸</span> ${title} <small>${list.length}</small>${chosen ? '<span class="dot" title="Ton avatar est ici"></span>' : ''}</button>
    <div class="avatars">${list.map((a) => `<button data-av="${esc(a.id)}" class="${!photoOn && a.id === ui.avatar ? 'on' : ''}" title="${esc(a.name)}">${avatarHtml(a.id, '#8c1027', 52)}</button>`).join('')}</div>
  </div>`;
}

function avatarPicker() {
  const photoOn = ui.usePhoto && !!ui.photo;
  const classics = AVATAR_IDS.map((a) => ({ id: a as string, name: AVATAR_NAMES[a] }));
  return `<div class="avcats">${avatarCategory('classiques', 'Classiques', classics, photoOn)}${dreamTeam.length ? avatarCategory('dreamteam', 'Dream Team', dreamTeam, photoOn) : ''}</div>
    <div class="photo-row">
      <button class="photo-pick ${photoOn ? 'on' : ''}" id="photo-pick">${ui.photo ? avatarHtml('photo:' + ui.photo, '#8c1027', 52) : '<span class="cam">📷</span>'}</button>
      <label class="btn photo-btn">📸 ${ui.photo ? 'Changer ma photo' : 'Utiliser une photo'}<input type="file" accept="image/*" id="photo-file" hidden /></label>
    </div>`;
}

/** Reconstruit l'écran sans perdre le pseudo / code tapés. */
function rerenderKeepingInputs() {
  const n = document.getElementById('name') as HTMLInputElement | null;
  if (n) ui.name = n.value;
  const c = document.getElementById('code') as HTMLInputElement | null;
  if (c) code = c.value.trim().toUpperCase();
  screenKey = '';
  render();
}

function bindAvatarPicker() {
  document.querySelectorAll('[data-cat-toggle]').forEach((b) =>
    b.addEventListener('click', () => {
      const id = (b as HTMLElement).dataset.catToggle!;
      if (openCats.has(id)) openCats.delete(id);
      else openCats.add(id);
      b.closest('.avcat')?.classList.toggle('open', openCats.has(id));
    }),
  );
  document.querySelectorAll('[data-av]').forEach((b) =>
    b.addEventListener('click', () => {
      ui.avatar = (b as HTMLElement).dataset.av!;
      ui.usePhoto = false;
      document.querySelectorAll('[data-av]').forEach((x) => x.classList.toggle('on', x === b));
      document.querySelectorAll('.avcat .dot').forEach((d) => d.remove());
      b.closest('.avcat')?.querySelector('.avcat-head')?.insertAdjacentHTML('beforeend', '<span class="dot" title="Ton avatar est ici"></span>');
      document.getElementById('photo-pick')?.classList.remove('on');
    }),
  );
  document.getElementById('photo-pick')?.addEventListener('click', () => {
    if (!ui.photo) return ($('#photo-file') as HTMLInputElement).click();
    ui.usePhoto = true;
    document.querySelectorAll('[data-av]').forEach((x) => x.classList.remove('on'));
    $('#photo-pick').classList.add('on');
  });
  document.getElementById('photo-file')?.addEventListener('change', async (e) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    try {
      ui.photo = await squarePhoto(f);
      ui.usePhoto = true;
      try {
        localStorage.setItem('casinholic-photo', ui.photo);
      } catch {}
      rerenderKeepingInputs();
    } catch {
      alert('Impossible de lire cette image.');
    }
  });
}

function saveAvatarChoice() {
  localStorage.setItem('casinholic-avatar', ui.avatar);
  localStorage.setItem('casinholic-use-photo', ui.usePhoto ? '1' : '0');
}

/** Recadre la photo au carré (centre) et la réduit à 256 px en JPEG (~20 Ko). */
async function squarePhoto(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d')!;
    g.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, 256, 256);
    return c.toDataURL('image/jpeg', 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function joinScreen(): Screen {
  return {
    key: 'join' + joinError + code,
    html: () => `<div class="join"><div class="join-logo" id="join-logo"></div><p class="center muted">Le casino où on mise des gorgées 🍺</p>
      <input class="field code" id="code" maxlength="4" placeholder="CODE" value="${esc(code)}" autocomplete="off" />
      <input class="field" id="name" maxlength="14" placeholder="Ton pseudo" value="${esc(ui.name)}" autocomplete="off" />
      ${avatarPicker()}
      <button class="btn gold" id="go" style="margin-top:18px">Rejoindre la table</button>
      <div class="error">${esc(joinError)}</div></div>`,
    bind: () => {
      mountLogo($('#join-logo'), { layout: 'col' });
      bindAvatarPicker();
      $('#go').onclick = () => {
        code = ($('#code') as HTMLInputElement).value.trim().toUpperCase();
        ui.name = ($('#name') as HTMLInputElement).value.trim();
        localStorage.setItem('casinholic-name', ui.name);
        saveAvatarChoice();
        joinError = '';
        if (!ui.name) {
          joinError = 'Il te faut un pseudo !';
          screenKey = '';
          return render();
        }
        tryJoin(ui.name);
      };
    },
  };
}

// ------------------------------------------------------------ jeux
function gameScreen(): Screen {
  const g = state.game;
  const id = g.id as GameId;
  if (id === 'roulette') return rouletteScreen(g);
  if (id === 'slots') return slotsScreen(g);
  if (id === 'bouchon') return bouchonScreen(g);
  if (id === 'blackjack') return blackjackScreen(g);
  if (id === 'sicbo') return sicboScreen(g);
  if (id === 'pachinko') return pachinkoScreen(g);
  if (id === 'guichet') return guichetScreen(g);
  if (id === 'bar') return barScreen(g);
  return courseScreen(g);
}

const header = (g: any, label: string) => `<div class="center muted" style="font-weight:600">${GAME_INFO[g.id as GameId].icon} ${label}</div>`;

function amountPicker(current: number, max: number, act: string) {
  return `<div class="amounts">${Array.from({ length: max }, (_, i) => i + 1).map((n) => `<button data-act="${act}" data-n="${n}" class="${n === current ? 'on' : ''}">${n}</button>`).join('')}</div>`;
}

function rouletteScreen(g: any): Screen {
  const mine = (key: string) => g.bets.find((b: any) => b.key === key)?.amount;
  // la cote est écrite une fois, à côté de la catégorie ; chaque case n'affiche que son nom (+ les chiffres couverts)
  const btn = (key: string, cls = '', title = BETS[key].short, sub = '') => {
    const m = mine(key);
    return `<button class="betbtn ${cls}" data-act="bet:add" data-key="${key}" ${g.locked ? 'disabled' : ''}>${esc(title)}${sub ? `<small class="range">${sub}</small>` : ''}${m ? `<span class="mine">${g.fixed ? '✔' : m}</span>` : ''}</button>`;
  };
  const cat = (name: string, key: string) => `<div class="betcat"><span>${name}</span><b>${payoutLabel(BETS[key].payout)}</b></div>`;
  if (g.phase === 'bet') {
    let grid = '';
    if (ui.tab === 'simples')
      grid = `${cat('Chances simples', 'rouge')}<div class="betgrid">${btn('rouge', 'rouge')}${btn('noir', 'noir')}${btn('pair')}${btn('impair')}${btn('manque', '', 'Manque', '1 → 18')}${btn('passe', '', 'Passe', '19 → 36')}</div>`;
    if (ui.tab === 'douz')
      grid = `${cat('Douzaines', 'd1')}<div class="betgrid three">${[1, 2, 3].map((d) => btn('d' + d, '', `${d === 1 ? '1re' : d + 'e'} douz.`, `${(d - 1) * 12 + 1} → ${d * 12}`)).join('')}</div>
        ${cat('Colonnes', 'c1')}<div class="betgrid three">${[1, 2, 3].map((c) => btn('c' + c, '', `Colonne ${c}`, `${c}, ${c + 3}, ${c + 6} … ${c + 33}`)).join('')}</div>`;
    if (ui.tab === 'six') grid = `${cat('Sixains (6 numéros qui se suivent)', 's1')}<div class="betgrid three">${[1, 2, 3, 4, 5, 6].map((s) => btn('s' + s, '', `Sixain ${s}`, `${(s - 1) * 6 + 1} → ${s * 6}`)).join('')}</div>`;
    if (ui.tab === 'plein')
      grid = `${cat('Plein (un seul numéro)', 'n7')}<p class="muted center" style="margin:4px 0 0;font-size:13px">${g.fixed ? 'Cul sec à imposer + immunité 👑' : 'Gros gain + immunité 👑'}</p><div class="betgrid nums">${Array.from({ length: 37 }, (_, n) => {
        const m = mine('n' + n);
        return `<button class="betbtn ${numberColor(n)}" data-act="bet:add" data-key="n${n}" ${g.locked ? 'disabled' : ''}>${n}${m ? `<span class="mine">${g.fixed ? '✔' : m}</span>` : ''}</button>`;
      }).join('')}</div>`;
    const tabs = [['simples', 'Chances'], ['douz', 'Douz./Col.'], ['six', 'Sixains'], ['plein', 'Plein']]
      .map(([k, l]) => `<button data-act="tab" data-tab="${k}" class="${ui.tab === k ? 'on' : ''}">${l}</button>`)
      .join('');
    const bets = [...g.prison.map((b: any) => `<span class="prison">🔒 ${b.amount} · ${esc(BETS[b.key].short)}</span>`), ...g.bets.map((b: any) => `<span>${g.fixed ? '' : `${b.amount} · `}${esc(BETS[b.key].label)}${g.locked ? '' : `<button data-act="bet:remove" data-key="${b.key}">✕</button>`}</span>`)].join('');
    return {
      key: 'r-bet' + JSON.stringify([g.spin, g.bets, g.locked, ui.tab, ui.amount, g.prison]),
      html: () => `${header(g, `Tour ${g.spin}/${g.rounds} — Faites vos jeux`)}
        ${g.locked ? '' : `${g.fixed ? FIXED_HINT : `<div class="center muted" style="margin-top:8px">Mise par pari (gorgées)</div>${amountPicker(Math.min(ui.amount, LIMITS.rouletteBet), LIMITS.rouletteBet, 'amount')}`}<div class="tabs">${tabs}</div>${grid}`}
        <div class="card"><div style="display:flex;justify-content:space-between;margin-bottom:8px"><b>${g.fixed ? 'Mon pari' : 'Mes mises'}</b>${g.fixed ? '' : `<span class="muted">${g.total} / ${g.maxStake}</span>`}</div><div class="mybets">${bets || `<span style="background:none;color:var(--muted)">${g.fixed ? 'Aucun pari' : 'Aucune mise'}</span>`}</div></div>
        ${g.locked ? '<div class="verdict">✔ C’est joué ! Regarde la télé</div>' : `<button class="btn gold" data-act="bet:lock" ${g.total || g.prison.length ? '' : 'disabled'}>${g.fixed ? 'Valider mon pari' : 'Valider mes mises'}</button>`}`,
    };
  }
  if (g.phase === 'spin')
    return {
      key: 'r-spin' + g.spin,
      html: () => `${header(g, `Tour ${g.spin}/${g.rounds}`)}<div class="center" style="margin-top:40px"><div class="wait-anim">🎡</div><div class="title">Rien ne va plus…</div><p class="muted">Les yeux sur la télé !</p>
        <div class="mybets" style="justify-content:center">${g.bets.map((b: any) => `<span>${g.fixed ? '' : `${b.amount} · `}${esc(BETS[b.key].label)}</span>`).join('')}</div></div>`,
    };
  const o = g.outcome;
  return {
    key: 'r-res' + g.spin,
    html: () => {
      let verdict = '<div class="verdict muted">Tu n’avais pas misé</div>';
      if (o) {
        const parts = [];
        if (o.culsec) parts.push('<div class="verdict w">👑 PLEIN ! Cul sec à imposer</div>');
        if (o.give) parts.push(`<div class="verdict w">Tu distribues ${o.give} 🍺</div>`);
        if (o.drink) parts.push(`<div class="verdict l">Tu bois ${o.drink} 🍺</div>`);
        if (o.details.some((d: any) => d.status === 'prison')) parts.push('<div class="verdict">🔒 Tes chances simples vont en prison</div>');
        if (o.details.some((d: any) => d.status === 'refund')) parts.push('<div class="verdict">🔓 Libéré de prison !</div>');
        verdict = parts.join('') || LOST_FREE;
      }
      return `${header(g, `Tour ${g.spin}/${g.rounds}`)}<div class="result-num ${g.color}">${g.result}</div>${verdict}`;
    },
  };
}

function slotsScreen(g: any): Screen {
  const active = state.players.find((p: any) => p.id === g.active);
  const top = `${header(g, `Tour ${Math.min(g.round, g.rounds)}/${g.rounds}`)}<div class="card center">Ma cagnotte : <b class="title" style="font-size:26px">${g.myCagnotte}</b> 🍺</div>`;
  if (g.phase === 'turn' && g.isActive && !g.canPull) {
    return {
      key: 'sl-wait' + g.turn + g.waitingVotes,
      html: () => `${top}<div class="center" style="margin-top:20px"><div class="wait-anim">🔒</div><div class="title">Levier bloqué</div>
        <p>Les autres parient sur ton tirage…<br><b>${g.waitingVotes}</b> joueur${g.waitingVotes > 1 ? 's' : ''} n’${g.waitingVotes > 1 ? 'ont' : 'a'} pas encore voté.</p></div>
        <div class="lever-zone locked"><div class="lever-knob">🔒</div></div>`,
    };
  }
  if (g.phase === 'turn' && g.isActive) {
    return {
      key: 'sl-lever' + g.turn,
      html: () => `${top}<div class="lever-hint">⬇ TIRE LE LEVIER ⬇</div><div class="lever-zone" id="lever"><div class="lever-knob" id="knob">TIRE</div></div>`,
      bind: () => bindLever(),
    };
  }
  if (g.phase === 'turn' && !g.canVote)
    return {
      key: 'sl-novote' + g.turn,
      html: () => `${top}<div class="center"><div style="margin:8px 0">${active ? avatarHtml(active.avatar, active.color, 96) : ''}</div><div class="title" style="color:${active?.color}">${esc(active?.name ?? '')}</div><p>va tirer le levier… Regarde la télé !</p></div>
        <p class="center muted">Plus assez de tirages pour une série de 3 bons pronos : pas de pari pour toi.</p>`,
    };
  if (g.phase === 'turn')
    return {
      key: 'sl-vote' + g.turn + g.myVote,
      html: () => `${top}<div class="center"><div style="margin:8px 0">${active ? avatarHtml(active.avatar, active.color, 96) : ''}</div><div class="title" style="color:${active?.color}">${esc(active?.name ?? '')}</div><p>va tirer le levier… Tu paries quoi ?</p></div>
        <div class="row2"><button class="btn ${g.myVote === 'win' ? 'green' : ''}" data-act="vote" data-v="win">👍 Gagné</button><button class="btn ${g.myVote === 'lose' ? 'pink' : ''}" data-act="vote" data-v="lose">👎 Perdu</button></div>
        <p class="center muted">🔮 3 bons pronos d’affilée = 1 gorgée à distribuer${g.myStreak ? ` (série : ${g.myStreak}/3)` : ''}<br>Te tromper ne coûte rien.</p>`,
    };
  if (g.phase === 'spin')
    return { key: 'sl-spin' + g.turn, html: () => `${top}<div class="center" style="margin-top:30px"><div class="wait-anim">🎰</div><div class="title">Ça tourne…</div></div>` };
  if (g.phase === 'result' && g.isActive && g.doubleOffered)
    return {
      key: 'sl-double' + g.turn,
      html: () => `${top}<div class="verdict w">${esc(g.result.label)}</div><p class="center">Tu encaisses ou tu tentes le <b>quitte ou double</b> ?<br><span class="muted">Perdu = tu bois ton gain</span></p>
        <button class="btn green" data-act="double" data-c="0">💰 J’encaisse +${g.result.gain}</button><button class="btn gold" data-act="double" data-c="1">🎲 Quitte ou double</button>`,
    };
  const vote =
    g.voteOk === null
      ? ''
      : g.streakBonus
        ? '<div class="verdict w">🔮 3 bons pronos d’affilée ! +1 gorgée à distribuer</div>'
        : g.voteOk
          ? `<div class="verdict w">Bien vu ! 👍 <small>(série ${g.myStreak}/3)</small></div>`
          : '<div class="verdict l">Raté… rien à boire 😮‍💨</div>';
  const coin = g.coin === null ? '' : g.coin ? '<div class="verdict w">🎲 DOUBLÉ !</div>' : '<div class="verdict l">🎲 PERDU…</div>';
  return {
    key: 'sl-res' + g.turn + g.phase + g.voteOk + g.coin,
    html: () => `${top}<div class="verdict">${esc(g.result?.label ?? '')}</div>${vote}${coin}
      <div class="card">${g.ranking.map((r: any, i: number) => {
        const p = state.players.find((x: any) => x.id === r.id);
        return `<div style="display:flex;justify-content:space-between;padding:4px 0"><span style="display:inline-flex;align-items:center;gap:6px">${i + 1}. ${avatarHtml(p?.avatar, p?.color, 24)} ${esc(p?.name ?? '')}</span><b>${r.c} 🍺</b></div>`;
      }).join('')}</div>`,
  };
}

function bindLever() {
  const zone = $('#lever');
  const knob = $('#knob');
  const maxY = zone.clientHeight - knob.clientHeight - 32;
  let startY = 0;
  let dragging = false;
  let y = 0;
  ui.pulled = false;
  const set = (v: number) => {
    y = Math.max(0, Math.min(maxY, v));
    knob.style.transform = `translateY(${y}px)`;
  };
  knob.addEventListener('pointerdown', (e) => {
    dragging = true;
    startY = e.clientY - y;
    knob.setPointerCapture(e.pointerId);
    knob.style.transition = 'none';
  });
  knob.addEventListener('pointermove', (e) => {
    if (!dragging || ui.pulled) return;
    set(e.clientY - startY);
    if (y > maxY * 0.85) {
      ui.pulled = true;
      dragging = false;
      navigator.vibrate?.([40, 30, 120]);
      send('slots:pull');
      knob.style.transition = 'transform .5s cubic-bezier(.3,1.8,.5,1)';
      setTimeout(() => set(0), 120);
    }
  });
  const up = () => {
    dragging = false;
    if (!ui.pulled) {
      knob.style.transition = 'transform .3s';
      set(0);
    }
  };
  knob.addEventListener('pointerup', up);
  knob.addEventListener('pointercancel', up);
}

function bouchonScreen(g: any): Screen {
  if (g.phase === 'bet')
    return {
      key: 'b-bet' + g.round + g.bet + g.locked,
      html: () => `${header(g, `Bouteille ${g.round}/${g.rounds}`)}<div class="center" style="margin-top:20px"><div class="big-emoji">🍾</div><div class="title">Ta mise</div><p class="muted">Gain = mise × multiplicateur au moment où tu lâches<br>Bouchon sauté avant = tu bois ta mise</p></div>
        ${g.locked ? `<div class="verdict">✔ ${g.bet} gorgée${g.bet > 1 ? 's' : ''} misée${g.bet > 1 ? 's' : ''}</div><p class="center muted">Prépare ton pouce…</p>` : `${amountPicker(g.bet, LIMITS.bouchonBet, 'bouchon-amount')}<button class="btn gold" data-act="bouchon:lock">Valider</button>`}`,
    };
  if (g.phase === 'ready' || g.phase === 'rising') {
    if (g.phase === 'rising' && ui.risingRound !== g.round) {
      ui.risingRound = g.round;
      ui.risingStart = performance.now() - (g.risingElapsed ?? 0);
    }
    const stateCls = g.cashed ? 'cashed' : g.phase === 'rising' && !g.participant ? 'dead' : '';
    return {
      key: 'b-hold' + g.round + (g.cashed ?? '') + (g.phase === 'rising' && !g.participant ? 'x' : ''),
      html: () => `${header(g, `Bouteille ${g.round}/${g.rounds} · mise ${g.bet}`)}
        <div class="hold ${stateCls}" id="hold"><div id="hold-txt">${g.cashed ? `💰<span class="m">×${g.cashed.toFixed(2)}</span>ENCAISSÉ` : g.phase === 'rising' && !g.participant ? 'Trop tard<br>pas de pouce 👎' : 'POSE TON<br>POUCE ICI<br>👍'}</div></div>
        <p class="center" id="hold-hint">${g.cashed ? 'Bien joué, regarde la télé !' : g.phase === 'ready' ? 'Garde le doigt appuyé, ça va partir !' : 'Lâche pour encaisser !'}</p>`,
      bind: () => bindHold(),
      live: () => {
        const st = state.game;
        if (!st || st.id !== 'bouchon' || st.phase !== 'rising' || st.cashed || !st.participant) return;
        const m = Math.floor(Math.exp(st.k * ((performance.now() - ui.risingStart) / 1000)) * 100) / 100;
        const t = document.getElementById('hold-txt');
        if (t) t.innerHTML = `<span class="m">×${m.toFixed(2)}</span>Lâche = tu donnes ${Math.round(st.bet * m)}`;
        const hint = document.getElementById('hold-hint');
        if (hint) hint.textContent = st.holding || document.getElementById('hold')?.classList.contains('pressed') ? 'LÂCHE POUR ENCAISSER !' : 'Lâche pour encaisser !';
      },
    };
  }
  const o = g.outcome;
  return {
    key: 'b-crash' + g.round,
    html: () => `${header(g, `Bouteille ${g.round}/${g.rounds}`)}<div class="center" style="margin-top:20px"><div class="big-emoji">💥</div><div class="title">POP ! ×${g.crashAt?.toFixed(2)}</div></div>
      ${o ? (o.give ? `<div class="verdict w">Tu distribues ${o.give} 🍺${o.bonus ? '<br>😎 Trompe-la-mort !' : ''}</div>` : `<div class="verdict l">Tu bois ${o.drink} 🍺</div>`) : ''}`,
  };
}

function bindHold() {
  const el = document.getElementById('hold');
  if (!el) return;
  const g = state.game;
  if (g.cashed) return;
  if (state.game.holding) el.classList.add('pressed');
  const down = (e: PointerEvent) => {
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    el.classList.add('pressed');
    navigator.vibrate?.(30);
    send('bouchon:press');
  };
  const up = () => {
    if (!el.classList.contains('pressed')) return;
    el.classList.remove('pressed');
    send('bouchon:release');
  };
  el.addEventListener('pointerdown', down);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('contextmenu', (e) => e.preventDefault());
}

/** Cheval cité dans un texte : pastille du numéro (blanc, chiffre noir) + nom à sa couleur. */
const horseTag = (h: number) => `<span class="hnum" style="--hc:${HORSES[h].color}">${h + 1}</span> <b style="color:${HORSES[h].color}">${HORSES[h].name}</b>`;

function courseScreen(g: any): Screen {
  if (ui.courseRound !== g.round) {
    ui.courseRound = g.round;
    ui.horse = -1;
  }
  if (g.phase === 'bet') {
    const selected = g.bet ? g.bet.horse : ui.horse;
    const amt = g.bet ? g.bet.amount : ui.horseAmount;
    return {
      key: 'c-bet' + JSON.stringify([g.round, g.bet, g.locked, ui.horse, ui.horseAmount]),
      html: () => `${header(g, `Course ${g.round}/${g.rounds} — Choisis ton cheval`)}
        ${HORSES.map((h, i) => `<button class="horse ${selected === i ? 'on' : ''}" style="--hc:${h.color}" data-act="horse" data-h="${i}" ${g.locked ? 'disabled' : ''}>
          <span class="hnum">${i + 1}</span><span class="nm">${h.name}<small>${g.probs ? `${Math.round(g.probs[i] * 100)} % de chances de gagner` : ''}</small></span><span class="odd ${g.odds[i] === 'culsec' ? 'cs' : ''}">${payoutLabel(g.odds[i])}</span></button>`).join('')}
        ${g.locked ? `<div class="verdict">✔ ${g.fixed ? 'Pari' : `${amt} gorgée${amt > 1 ? 's' : ''}`} sur ${horseTag(g.bet.horse)}</div>` : `${g.fixed ? '<p class="center muted" style="margin-top:12px">Mise fixe de 1 : gagné = la cote, perdu = 1 gorgée</p>' : `<div class="center muted" style="margin-top:12px">Mise</div>${amountPicker(amt, LIMITS.courseBet, 'horse-amount')}`}<button class="btn gold" data-act="course:lock" ${selected < 0 ? 'disabled' : ''}>Valider mon pari</button>`}`,
    };
  }
  if (g.phase === 'race')
    return {
      key: 'c-race' + g.round,
      html: () => `${header(g, `Course ${g.round}/${g.rounds}`)}<div class="center" style="margin-top:40px"><div class="big-emoji">🏇</div><div class="title">C’est parti !</div>
        ${g.bet ? `<p>Ton cheval : ${horseTag(g.bet.horse)}</p><p class="muted">Encourage-le, crie, regarde la télé !</p>` : ''}</div>`,
    };
  const o = g.outcome;
  return {
    key: 'c-res' + g.round,
    html: () => `${header(g, `Course ${g.round}/${g.rounds}`)}<div class="center" style="margin-top:20px"><div class="big-emoji">🏁</div>
      ${g.podium.map((h: number, i: number) => `<div style="font-size:${i ? 18 : 24}px;margin:4px 0">${['🥇', '🥈', '🥉'][i]} ${horseTag(h)}</div>`).join('')}</div>
      ${o ? (o.culsec ? '<div class="verdict w">🥃 CUL SEC à imposer !</div>' : o.give ? `<div class="verdict w">Tu distribues ${o.give} 🍺</div>` : `<div class="verdict l">Tu bois ${o.drink} 🍺</div>`) : ''}`,
  };
}

// ------------------------------------------------------------ black jack
const cardHtml = (c: any) =>
  c ? `<span class="pcard ${c.s === '♥' || c.s === '♦' ? 'red' : ''}">${c.r}<small>${c.s}</small></span>` : '<span class="pcard back"></span>';
const handHtml = (cards: any[]) => `<div class="phand">${cards.map(cardHtml).join('')}</div>`;

function blackjackScreen(g: any): Screen {
  const head = header(g, `Main ${g.round}/${g.rounds}`);
  const dealer = `<div class="bj-row"><span class="muted">Banque</span>${handHtml(g.dealer.cards)}<b>${g.dealer.total || ''}</b></div>`;
  const me = g.hand;
  const mine = me
    ? `<div class="bj-row me"><span>Toi</span>${handHtml(me.cards)}<b class="${me.total > 21 ? 'bust' : ''}">${me.soft && me.total < 21 ? `${me.total - 10} / ${me.total}` : me.total}</b></div>`
    : '';
  if (g.phase === 'turn' && g.isActive) {
    return {
      key: 'bj-turn' + JSON.stringify([g.round, me?.cards.length]),
      html: () => `${head}<div class="center title" style="margin:10px 0">À toi de jouer !</div>${dealer}${mine}
        <div class="bj-btns">
          <button class="btn bj-hit" data-act="bj:hit">CARTE !</button>
          <button class="btn bj-stand" data-act="bj:stand">STOP</button>
        </div>`,
      bind: () => navigator.vibrate?.([60, 40, 60]),
    };
  }
  const o = g.outcome;
  const active = g.activeId ? state.players.find((p: any) => p.id === g.activeId) : null;
  const label: Record<string, string> = {
    win: `<div class="verdict w">Gagné ! Tu distribues ${o?.give} 🍺</div>`,
    blackjack: `<div class="verdict w">⭐ BLACK JACK ! Tu distribues ${o?.give} 🍺</div>`,
    push: '<div class="verdict">Égalité avec la banque : rien</div>',
    lose: '<div class="verdict l">La banque gagne… rien pour toi</div>',
    bust: '<div class="verdict l">Sauté ! Rien pour toi</div>',
  };
  let status = '';
  if (g.phase === 'deal') status = 'Distribution des cartes…';
  if (g.phase === 'turn') status = active ? `Au tour de ${avatarHtml(active.avatar, active.color, 26)} <b style="color:${active.color}">${esc(active.name)}</b>` : '';
  if (g.phase === 'dealer') status = 'La banque joue…';
  if (me?.status === 'bust' && g.phase !== 'result') status = '💥 Sauté… on attend la fin de la main';
  if (me?.status === 'blackjack' && g.phase !== 'result') status = '⭐ BLACK JACK ! Attends la banque…';
  if (g.suspense) status = '<span class="bj-susp">🥁 Suspense… regarde la télé !</span>';
  return {
    key: 'bj-wait' + JSON.stringify([g.phase, g.round, g.activeId, me?.cards.length, me?.total, me?.status, g.dealer.cards.length, g.dealer.total, g.suspense, !!o]),
    html: () => `${head}${dealer}${mine}<div class="center" style="margin-top:16px;font-size:19px">${status}</div>${o ? label[o.result] : ''}`,
  };
}

// ------------------------------------------------------------ sic bo
function sicboScreen(g: any): Screen {
  const head = header(g, `Lancer ${g.round}/${g.rounds}`);
  const mine = (key: string) => g.bets.find((b: any) => b.key === key)?.amount;
  const btn = (key: string, label: string, cls = '') => {
    const info = SICBO_BETS[key];
    const m = mine(key);
    return `<button class="betbtn sb ${cls}" data-act="sb:add" data-key="${key}" ${g.locked ? 'disabled' : ''}>${label}<small>${payoutLabel(info.payout)}</small>${m ? `<span class="mine">${g.fixed ? '✔' : m}</span>` : ''}</button>`;
  };
  if (g.phase === 'bet') {
    let grid = '';
    if (ui.sbTab === 'simples')
      grid = `<div class="betgrid">${btn('petit', 'PETIT<br><span class="muted">4 à 10</span>')}${btn('grand', 'GRAND<br><span class="muted">11 à 17</span>')}${btn('pair', 'PAIR')}${btn('impair', 'IMPAIR')}</div>
        <p class="muted center" style="margin:6px 0 0;font-size:13px">Perdus si les 3 dés sont identiques</p><div class="betgrid" style="grid-template-columns:1fr">${btn('triple', `TRIPLE ${diceHtml([3, 3, 3], 20, 3)}`, 'rouge')}</div>`;
    if (ui.sbTab === 'chiffres')
      grid = `<p class="muted center" style="margin:8px 0 0;font-size:13px">${payoutLabel(1)} par dé qui montre ce chiffre (jusqu’à ${payoutLabel(3)})</p><div class="betgrid three">${[1, 2, 3, 4, 5, 6].map((n) => btn('c' + n, dieHtml(n, 34))).join('')}</div>`;
    if (ui.sbTab === 'doubles')
      grid = `<p class="muted center" style="margin:8px 0 0;font-size:13px">Au moins deux dés identiques : ${payoutLabel(4)}</p><div class="betgrid three">${[1, 2, 3, 4, 5, 6].map((n) => btn('d' + n, diceHtml([n, n], 26, 3))).join('')}</div>`;
    if (ui.sbTab === 'totaux')
      grid = `<p class="muted center" style="margin:8px 0 0;font-size:13px">Somme exacte des 3 dés</p><div class="betgrid nums sbt">${Array.from({ length: 14 }, (_, i) => i + 4).map((t) => btn('t' + t, String(t), t === 4 || t === 17 ? 'rouge' : '')).join('')}</div>`;
    const tabs = [['simples', 'Petit/Grand'], ['chiffres', 'Chiffres'], ['doubles', 'Doubles'], ['totaux', 'Totaux']]
      .map(([k, l]) => `<button data-act="sb-tab" data-tab="${k}" class="${ui.sbTab === k ? 'on' : ''}">${l}</button>`)
      .join('');
    const bets = g.bets.map((b: any) => `<span>${g.fixed ? '' : `${b.amount} · `}${esc(SICBO_BETS[b.key].label)}${g.locked ? '' : `<button data-act="sb:remove" data-key="${b.key}">✕</button>`}</span>`).join('');
    return {
      key: 'sb-bet' + JSON.stringify([g.round, g.bets, g.locked, ui.sbTab, ui.sbAmount]),
      html: () => `${head}
        ${g.locked ? '' : `${g.fixed ? FIXED_HINT : `<div class="center muted" style="margin-top:8px">Mise par pari (gorgées)</div>${amountPicker(Math.min(ui.sbAmount, LIMITS.sicboBet), LIMITS.sicboBet, 'sb-amount')}`}<div class="tabs">${tabs}</div>${grid}`}
        <div class="card"><div style="display:flex;justify-content:space-between;margin-bottom:8px"><b>${g.fixed ? 'Mon pari' : 'Mes mises'}</b>${g.fixed ? '' : `<span class="muted">${g.total} / ${g.maxStake}</span>`}</div><div class="mybets">${bets || `<span style="background:none;color:var(--muted)">${g.fixed ? 'Aucun pari' : 'Aucune mise'}</span>`}</div></div>
        ${g.locked ? '<div class="verdict">✔ C’est joué ! Regarde la télé</div>' : `<button class="btn gold" data-act="sb:lock" ${g.total ? '' : 'disabled'}>${g.fixed ? 'Valider mon pari' : 'Valider mes mises'}</button>`}`,
    };
  }
  if (g.phase === 'roll')
    return {
      key: 'sb-roll' + g.round,
      html: () => `${head}<div class="center" style="margin-top:40px"><div class="wait-anim shake">🎲</div><div class="title">Le gobelet secoue…</div><p class="muted">Les yeux sur la télé !</p>
        <div class="mybets" style="justify-content:center">${g.bets.map((b: any) => `<span>${g.fixed ? '' : `${b.amount} · `}${esc(SICBO_BETS[b.key].label)}</span>`).join('')}</div></div>`,
    };
  const o = g.outcome;
  const d = g.dice as number[];
  return {
    key: 'sb-res' + g.round,
    html: () => {
      const parts: string[] = [];
      if (o?.culsec) parts.push('<div class="verdict w">🥃 CUL SEC à imposer !</div>');
      if (o?.give) parts.push(`<div class="verdict w">Tu distribues ${o.give} 🍺</div>`);
      if (o?.drink) parts.push(`<div class="verdict l">Tu bois ${o.drink} 🍺</div>`);
      return `${head}<div class="center" style="margin:18px 0 6px">${diceHtml(d, 64, 10)}</div>
        <div class="center title">${isTriple(d) ? `TRIPLE ${d[0]} !` : `Total ${diceTotal(d)}`}</div>${parts.join('') || (o ? LOST_FREE : '<div class="verdict muted">Tu n’avais pas misé</div>')}`;
    },
  };
}

// ------------------------------------------------------------ pachinko
function pachinkoScreen(g: any): Screen {
  const head = header(g, `Manche ${g.round}/${g.rounds}`);
  if (g.elapsed != null) ui.pachiT0 = performance.now() - g.elapsed;
  if (g.phase === 'turn' && g.isActive) {
    return {
      key: 'pa-turn' + g.round + g.activeId,
      html: () => `${head}<div class="center title" id="pa-title" style="margin:6px 0">${g.started ? 'Ajuste ta puissance !' : 'À toi ! Touche la molette'}</div>
        <div class="pachi-ctl">
          <div class="pachi-info"><div class="muted">Billes</div><div id="pa-balls" class="pa-balls"></div><div class="muted" style="margin-top:14px">Score</div><div id="pa-score" class="pa-score">0</div></div>
          <div class="pslider" id="pslider"><div class="pfill" id="pfill"></div><div class="pthumb" id="pthumb"><span id="pval"></span></div><div class="plabels"><span>fort</span><span>doux</span></div></div>
        </div>
        <p class="center muted" style="font-size:14px">Garde le doigt dessus : si tu lâches, la molette retombe ! La puissance ondule toute seule, corrige sans arrêt. Une bille part toutes les 1,5 s.</p>`,
      bind: () => bindPachiSlider(),
      live: () => {
        const st = state.game;
        if (!st || st.id !== 'pachinko') return;
        const now = st.started ? performance.now() - ui.pachiT0 : -1;
        const ti = document.getElementById('pa-title');
        const want = !st.started ? 'À toi ! Touche la molette' : st.fired >= PACHI.balls ? 'Dernières billes…' : 'Ajuste ta puissance !';
        if (ti && ti.textContent !== want) ti.textContent = want;
        const left = PACHI.balls - st.fired;
        const b = document.getElementById('pa-balls');
        if (b) b.innerHTML = Array.from({ length: PACHI.balls }, (_, i) => `<i class="${i < left ? 'on' : ''}"></i>`).join('');
        const sc = document.getElementById('pa-score');
        if (sc) sc.textContent = String(st.shots.filter((x: any) => x.landAt <= now).reduce((a: number, x: any) => a + x.points, 0));
      },
    };
  }
  if (g.phase === 'turn') {
    const active = state.players.find((p: any) => p.id === g.activeId);
    return {
      key: 'pa-wait' + JSON.stringify([g.round, g.activeId, g.myScore]),
      html: () => `${head}<div class="center" style="margin-top:24px"><div style="margin:8px 0">${active ? avatarHtml(active.avatar, active.color, 90) : ''}</div>
        <div class="title" style="color:${active?.color}">${esc(active?.name ?? '')}</div><p>lance ses billes… regarde la télé !</p>
        ${g.played ? `<div class="verdict">Ton score : ${g.myScore} pts</div>` : g.waitCount ? `<p class="muted">Ton tour dans ${g.waitCount} joueur${g.waitCount > 1 ? 's' : ''}</p>` : ''}</div>`,
    };
  }
  const r = g.result;
  return {
    key: 'pa-res' + g.round,
    html: () => `${head}<div class="center" style="margin-top:20px"><div class="big-emoji">${r ? ['🥇', '🥈', '🥉'][r.rank] ?? '🔮' : '🔮'}</div>
      <div class="title">${r ? `${r.score} points` : 'Fin de manche'}</div></div>
      ${r?.give ? `<div class="verdict w">${r.rank + 1}${r.rank ? 'e' : 'er'} : tu distribues ${r.give} 🍺</div>` : '<div class="verdict muted">Pas la meilleure manche cette fois</div>'}`,
  };
}

/** Molette de puissance : on glisse le doigt de haut (fort) en bas (doux). Envoi ~12 fois par seconde. */
function bindPachiSlider() {
  const el = document.getElementById('pslider');
  if (!el) return;
  let lastSent = 0;
  let pending = false;
  const show = () => {
    const pct = Math.round(ui.pachiPower * 100);
    $('#pthumb').style.bottom = `calc(${pct}% - 28px)`;
    $('#pfill').style.height = `${pct}%`;
    $('#pval').textContent = String(pct);
  };
  const push = () => {
    const now = performance.now();
    if (now - lastSent > 80) {
      lastSent = now;
      pending = false;
      send('pachi:power', { p: Math.round(ui.pachiPower * 1000) / 1000 });
    } else if (!pending) {
      pending = true;
      setTimeout(() => pending && push(), 90);
    }
  };
  const set = (e: PointerEvent) => {
    const r = el.getBoundingClientRect();
    ui.pachiPower = Math.max(0, Math.min(1, 1 - (e.clientY - r.top) / r.height));
    show();
    push();
  };
  // anti-triche : dès que le doigt quitte la molette, elle retombe toute seule vers 0
  let fall = 0;
  const drop = () => {
    cancelAnimationFrame(fall);
    let t = performance.now();
    const step = () => {
      if (!el.isConnected) return;
      const now = performance.now();
      ui.pachiPower = Math.max(0, ui.pachiPower - ((now - t) / 1000) * 1.6);
      t = now;
      show();
      push();
      if (ui.pachiPower > 0) fall = requestAnimationFrame(step);
    };
    fall = requestAnimationFrame(step);
  };
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    cancelAnimationFrame(fall);
    el.setPointerCapture(e.pointerId);
    navigator.vibrate?.(20);
    set(e);
  });
  el.addEventListener('pointermove', (e) => {
    if (el.hasPointerCapture(e.pointerId)) set(e);
  });
  el.addEventListener('lostpointercapture', drop);
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  show();
}

// ------------------------------------------------------------ jeux de rapidité (guichet, bar)
function quickReset(g: any) {
  const k = `${g.id}-${g.round}`;
  if (ui.quickRound !== k) {
    ui.quickRound = k;
    ui.bills = [];
    ui.barLayers = [];
    ui.barWrong = false;
    // les bouteilles changent de place à chaque cocktail
    ui.barOrder = BOTTLES.map((x) => x.id).sort(() => Math.random() - 0.5);
  }
}

function quickResult(g: any, head: string, extra = '') {
  const w = g.winner ? state.players.find((p: any) => p.id === g.winner) : null;
  return {
    key: `q-res-${g.id}-${g.round}`,
    html: () => `${head}<div class="center" style="margin-top:24px">
      ${g.iWon ? `<div class="big-emoji">⚡</div><div class="title">Le plus rapide !</div><div class="verdict w">Tu distribues ${QUICK_PRIZE} 🍺</div><p class="muted">en ${(g.winMs / 1000).toFixed(1)} s</p>`
        : w ? `<div style="margin:8px 0">${avatarHtml(w.avatar, w.color, 90)}</div><div class="title" style="color:${w.color}">${esc(w.name)}</div><p>a été plus rapide (${(g.winMs / 1000).toFixed(1)} s)</p><div class="verdict muted">Rien pour toi cette fois</div>`
        : '<div class="big-emoji">⏱️</div><div class="title">Temps écoulé !</div><p class="muted">Personne n’a réussi</p>'}
      ${extra}</div>`,
  };
}

function guichetScreen(g: any): Screen {
  quickReset(g);
  const head = header(g, `Somme ${g.round}/${g.rounds}`);
  if (g.phase === 'show')
    return { key: `gu-show-${g.round}`, html: () => `${head}<div class="center" style="margin-top:50px"><div class="big-emoji">🤵</div><div class="title">Le croupier réfléchit<span class="dots"><i>.</i><i>.</i><i>.</i></span></div><p class="muted">Prépare tes doigts : la somme s’affiche ici dès qu’il l’annonce.</p></div>` };
  if (g.phase === 'result') return quickResult(g, head);
  return {
    key: `gu-play-${g.round}`,
    html: () => `<div class="gu-top" id="gu-drop"><div class="gu-ask">Le croupier demande <b>${g.target} €</b></div><div class="gu-pile" id="gu-pile"></div><div class="gu-total" id="gu-total"></div></div>
      <div class="gu-hint">↑ Glisse les liasses vers le comptoir · touche un billet posé pour le reprendre</div>
      <div class="gu-bundles">${BILLS.map((v) => `<div class="gu-b" data-v="${v}">${bundleHtml(v, 96)}</div>`).join('')}</div>`,
    bind: () => bindGuichet(g.target),
  };
}

function bindGuichet(target: number) {
  const drop = $('#gu-drop');
  const show = () => {
    const sum = billsTotal(ui.bills);
    $('#gu-pile').innerHTML = ui.bills.map((v, i) => `<button class="gu-placed" data-i="${i}" style="--r:${((i * 37) % 13) - 6}deg">${billHtml(v, 74)}</button>`).join('');
    const t = $('#gu-total');
    t.textContent = sum === target ? `✔ ${sum} € — payé !` : `${sum} € / ${target} €${sum > target ? ' — trop !' : ''}`;
    t.className = `gu-total ${sum === target ? 'ok' : sum > target ? 'over' : ''}`;
    drop.classList.toggle('ok', sum === target);
    drop.classList.toggle('over', sum > target);
    $('#gu-pile').querySelectorAll('.gu-placed').forEach((b) =>
      b.addEventListener('click', () => {
        ui.bills.splice(Number((b as HTMLElement).dataset.i), 1);
        send('cash:set', { bills: ui.bills });
        show();
      }),
    );
  };
  const add = (v: number) => {
    if (billsTotal(ui.bills) === target) return;
    ui.bills.push(v);
    navigator.vibrate?.(billsTotal(ui.bills) === target ? [40, 40, 120] : 15);
    send('cash:set', { bills: ui.bills });
    show();
  };
  document.querySelectorAll('.gu-b').forEach((el) => {
    const v = Number((el as HTMLElement).dataset.v);
    el.addEventListener('pointerdown', (e: Event) => {
      const pe = e as PointerEvent;
      pe.preventDefault();
      const ghost = document.createElement('div');
      ghost.className = 'gu-ghost';
      ghost.innerHTML = billHtml(v, 96);
      document.body.appendChild(ghost);
      const move = (x: number, y: number) => (ghost.style.transform = `translate(${x / pz - 52}px, ${y / pz - 28}px) rotate(-6deg)`);
      move(pe.clientX, pe.clientY);
      const onMove = (ev: PointerEvent) => move(ev.clientX, ev.clientY);
      const onUp = (ev: PointerEvent) => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        ghost.remove();
        const r = drop.getBoundingClientRect();
        // lâché sur le comptoir, ou bien « lancé » nettement vers le haut
        if (ev.clientY <= r.bottom + 10 || pe.clientY - ev.clientY > 120) add(v);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    });
  });
  show();
}

function barScreen(g: any): Screen {
  quickReset(g);
  const head = header(g, `Cocktail ${g.round}/${g.rounds}`);
  const n: number = g.layers ?? g.target?.length ?? 3;
  if (g.phase === 'show')
    return { key: `bar-show-${g.round}`, html: () => `${head}<div class="center" style="margin-top:40px"><div class="big-emoji">🧑</div><div class="title">${esc(g.customer ?? 'Un client')} réfléchit<span class="dots"><i>.</i><i>.</i><i>.</i></span></div><p class="muted">Regarde bien la TV : sa commande n’apparaît que là-bas, et ton écran s’active au même moment !</p></div>` };
  if (g.phase === 'result') return quickResult(g, head, g.target ? `<div style="margin-top:14px">${glassHtml(g.target, n, 60)}</div>` : '');
  return {
    key: `bar-play-${g.round}`,
    html: () => `<div class="bar-top" id="bar-drop"><small class="bar-cust">🧑 ${esc(g.customer ?? '')} · ${n} couches · la commande est sur la TV 📺</small>
        <div id="bar-glass"></div><button class="btn bar-empty" data-act="bar-empty">Vider 🗑️</button></div>
      <div class="bar-msg" id="bar-msg"></div>
      <div class="gu-hint">↑ Glisse une bouteille vers le verre pour verser (du bas vers le haut)</div>
      <div class="bar-bottles">${ui.barOrder.map((id) => `<div class="bar-slot" data-bottle="${id}">${bottleHtml(id)}</div>`).join('')}</div>`,
    bind: () => bindBar(n),
  };
}

function bottleHtml(id: string) {
  const b = bottle(id)!;
  return `<div class="bottle" style="--bc:${b.color}"><span class="neck"></span><span class="bod"><em>${b.name}</em></span></div>`;
}
/** Verre du joueur : rafraîchi aussi quand le serveur répond (bonne / mauvaise couche). */
let barShow: (() => void) | null = null;
/** Réponse du serveur à un versement : mauvaise couche → le verre est raté, on le vide. */
function onBarFx(ok: boolean, n: number) {
  if (ok) return void navigator.vibrate?.(15);
  if (n !== ui.barLayers.length || ui.barWrong) return; // réponse périmée (verre déjà vidé)
  ui.barWrong = true;
  navigator.vibrate?.([200]);
  barShow?.();
  setTimeout(() => {
    ui.barLayers = [];
    ui.barWrong = false;
    if (document.getElementById('bar-glass')) barShow?.();
  }, 750);
}

function bindBar(n: number) {
  const drop = $('#bar-drop');
  const show = () => {
    $('#bar-glass').innerHTML = glassHtml(ui.barLayers, n, 110);
    $('#bar-glass').classList.toggle('wrong', ui.barWrong);
    const m = $('#bar-msg');
    const full = ui.barLayers.length === n && !ui.barWrong;
    m.textContent = ui.barWrong ? '💥 Mauvaise couche ! On recommence…' : full ? '⏳ Le client goûte…' : `Couche ${ui.barLayers.length + 1} / ${n}`;
    m.className = `bar-msg ${ui.barWrong ? 'bad' : ''}`;
  };
  barShow = show;
  const pour = (id: string) => {
    if (ui.barWrong || ui.barLayers.length >= n) return;
    ui.barLayers.push(id);
    send('bar:set', { layers: ui.barLayers });
    drop.classList.remove('pour');
    void drop.offsetWidth;
    drop.classList.add('pour');
    show();
  };
  document.querySelectorAll('.bar-bottles [data-bottle]').forEach((el) => {
    const id = (el as HTMLElement).dataset.bottle!;
    el.addEventListener('pointerdown', (e: Event) => {
      const pe = e as PointerEvent;
      pe.preventDefault();
      if (ui.barWrong) return;
      const ghost = document.createElement('div');
      ghost.className = 'gu-ghost bar-ghost';
      ghost.innerHTML = bottleHtml(id);
      document.body.appendChild(ghost);
      el.classList.add('lifted');
      const move = (x: number, y: number, tilt = -8) => (ghost.style.transform = `translate(${x / pz - 37}px, ${y / pz - 60}px) rotate(${tilt}deg)`);
      move(pe.clientX, pe.clientY);
      const onMove = (ev: PointerEvent) => {
        const r = drop.getBoundingClientRect();
        // au-dessus du verre, la bouteille se penche pour verser
        move(ev.clientX, ev.clientY, ev.clientY <= r.bottom ? 125 : -8);
      };
      const onUp = (ev: PointerEvent) => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        ghost.remove();
        el.classList.remove('lifted');
        const r = drop.getBoundingClientRect();
        // lâchée sur le verre, ou bien « lancée » nettement vers le haut
        if (ev.type === 'pointerup' && (ev.clientY <= r.bottom + 10 || pe.clientY - ev.clientY > 120)) pour(id);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    });
  });
  show();
}

// ------------------------------------------------------------ distribution
function distScreen(): Screen {
  const d = state.dist;
  const me = d.me;
  if (d.phase !== 'choose' || !me || me.done) {
    return {
      key: 'd-wait' + d.phase + d.revealIndex + (me?.done ?? ''),
      html: () => `<div class="center" style="margin-top:40px"><div class="big-emoji">${d.phase === 'choose' ? (me?.done ? '✅' : '😬') : '📺'}</div><div class="title">${esc(d.title)}</div>
        <p>${d.phase === 'choose' ? (me?.done ? 'C’est envoyé ! On attend les autres…' : 'Les gagnants choisissent leurs victimes…') : 'Regarde la télé !'}</p></div>`,
    };
  }
  const targets = me.targets.map((t: any) => ({ ...t, p: state.players.find((x: any) => x.id === t.id) }));
  return {
    key: 'd-choose' + JSON.stringify(me),
    html: () => `<div class="center"><div class="title" style="font-size:24px">${esc(d.title)}</div>
      <p class="muted">${d.secret ? 'En secret ! Max la moitié de ta cagnotte par personne.' : 'Choisis qui boit tes gorgées.'}</p></div>
      ${me.sips ? `<div class="remaining">Reste ${me.remaining} / ${me.sips} 🍺</div>` : ''}
      ${targets.map((t: any) => {
        const v = me.alloc[t.id] ?? 0;
        const cs = me.culsecAlloc[t.id] ?? 0;
        return `<div class="target" style="--tc:${t.p?.color}"><span class="av">${avatarHtml(t.p?.avatar, t.p?.color, 36)}</span><span class="nm">${esc(t.p?.name ?? '')}${cs ? `<small>🥃 ×${cs}</small>` : ''}</span>
          ${me.culsec ? `<button class="cs-btn" data-act="dist-cs" data-t="${t.id}" ${me.remainingCulsec <= 0 ? 'disabled style="opacity:.3"' : ''}>🥃+</button>` : ''}
          ${me.sips ? `<div class="stepper"><button data-act="dist" data-t="${t.id}" data-d="-1" ${v <= 0 ? 'disabled' : ''}>−</button><span class="v">${v}</span><button class="plus" data-act="dist" data-t="${t.id}" data-d="1" ${me.remaining <= 0 || v >= t.max ? 'disabled' : ''}>+</button></div>` : ''}</div>`;
      }).join('')}
      ${me.culsec ? `<div class="remaining" style="margin-top:12px">Culs secs à imposer : ${me.remainingCulsec} 🥃</div>` : ''}
      <div class="row2" style="margin-top:14px"><button class="btn" data-act="dist:random">🎲 Au hasard</button><button class="btn gold" data-act="dist:done">Envoyer</button></div>
      <p class="center muted" style="font-size:13px">Ce qui reste est distribué au hasard à la fin du temps.</p>`,
  };
}

// ------------------------------------------------------------ clics (délégation)
document.addEventListener('click', (e) => {
  const el = (e.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
  if (!el || (el as HTMLButtonElement).disabled) return;
  const a = el.dataset.act!;
  const rerender = () => {
    screenKey = '';
    render();
  };
  switch (a) {
    case 'drank':
      send('drank');
      navigator.vibrate?.(50);
      break;
    case 'ready':
    case 'unready':
      send('ready', { ready: a === 'ready' });
      introSig = '';
      navigator.vibrate?.(40);
      break;
    case 'avatar-edit':
      ui.editAvatar = true;
      rerender();
      break;
    case 'avatar-save':
      ui.editAvatar = false;
      saveAvatarChoice();
      send('avatar', ui.usePhoto && ui.photo ? { photo: ui.photo } : { avatar: ui.avatar });
      rerender();
      break;
    case 'leave':
      localStorage.removeItem(tokenKey());
      joined = false;
      rerender();
      break;
    case 'amount':
      ui.amount = Number(el.dataset.n);
      rerender();
      break;
    case 'tab':
      ui.tab = el.dataset.tab!;
      rerender();
      break;
    case 'bet:add':
      send('bet:add', { key: el.dataset.key, amount: Math.min(ui.amount, LIMITS.rouletteBet) });
      navigator.vibrate?.(20);
      break;
    case 'bet:remove':
      send('bet:remove', { key: el.dataset.key });
      break;
    case 'bet:lock':
    case 'bouchon:lock':
    case 'dist:random':
    case 'dist:done':
      send(a);
      break;
    case 'vote':
      send('slots:vote', { vote: el.dataset.v });
      break;
    case 'double':
      send('slots:double', { choice: el.dataset.c === '1' });
      break;
    case 'bouchon-amount':
      send('bouchon:bet', { amount: Number(el.dataset.n) });
      break;
    case 'horse':
      ui.horse = Number(el.dataset.h);
      send('course:bet', { horse: ui.horse, amount: ui.horseAmount });
      break;
    case 'horse-amount':
      ui.horseAmount = Number(el.dataset.n);
      if (ui.horse >= 0) send('course:bet', { horse: ui.horse, amount: ui.horseAmount });
      else rerender();
      break;
    case 'course:lock':
      send('course:lock');
      break;
    case 'bj:hit':
    case 'bj:stand':
      send(a);
      navigator.vibrate?.(30);
      break;
    case 'sb-tab':
      ui.sbTab = el.dataset.tab!;
      rerender();
      break;
    case 'sb-amount':
      ui.sbAmount = Number(el.dataset.n);
      rerender();
      break;
    case 'sb:add':
      send('sicbo:add', { key: el.dataset.key, amount: Math.min(ui.sbAmount, LIMITS.sicboBet) });
      navigator.vibrate?.(20);
      break;
    case 'sb:remove':
      send('sicbo:remove', { key: el.dataset.key });
      break;
    case 'sb:lock':
      send('sicbo:lock');
      break;
    case 'rc-prev':
      goSlide(ui.ruleSlide - 1);
      break;
    case 'rc-next':
      goSlide(ui.ruleSlide + 1);
      break;
    case 'rc-go':
      goSlide(Number(el.dataset.i));
      break;
    case 'bar-empty':
      ui.barLayers = [];
      ui.barWrong = false;
      send('bar:set', { layers: [] });
      barShow?.();
      break;
    case 'dist':
      send('dist:add', { target: el.dataset.t, delta: Number(el.dataset.d) });
      break;
    case 'dist-cs':
      send('dist:add', { target: el.dataset.t, delta: 1, culsec: true });
      break;
  }
});

render();
