// Trailer de 30 s : on rejoue les vraies scènes 3D du jeu avec des états scénarisés,
// on compose tout dans un seul canvas 1920×1080 (3D + sous-titres) et on peut l'enregistrer en vidéo.
import * as THREE from 'three';
import { AVATAR_IDS, avatarSvg, type AvatarId } from '../../shared/avatars.ts';
import { HORSES } from '../../shared/game-data.ts';
import { audioTap, sfx } from '../host/sfx.ts';
import { Roulette3DScene } from '../host/three/roulette3d.ts';
import { Bouchon3DScene } from '../host/three/bouchon3d.ts';
import { Course3DScene } from '../host/three/course3d.ts';
import { Blackjack3DScene } from '../host/three/blackjack3d.ts';
import { Slots3DScene } from '../host/three/slots3d.ts';

const W = 1920;
const H = 1080;
const DURATION = 30;
const $ = (s: string) => document.querySelector(s) as HTMLElement;

// ------------------------------------------------------------ joueurs fictifs
const PLAYERS = [
  { id: 'a', name: 'Léa', avatar: 'f1', color: '#ff4d6d' },
  { id: 'b', name: 'Max', avatar: 'm4', color: '#4cc9f0' },
  { id: 'c', name: 'Inès', avatar: 'f4', color: '#ffb703' },
  { id: 'd', name: 'Tom', avatar: 'm3', color: '#3ddc97' },
].map((p) => ({ ...p, connected: true, toDrink: 0, toGive: 0, culSecToGive: 0, culSecToDrink: 0, shield: 0, immune: false, stats: { drunk: 0, given: 0, staked: 0 } }));
const ctx = { player: (id: string) => PLAYERS.find((p) => p.id === id) as any };
const base = (game: any) => ({ players: PLAYERS, game, now: Date.now(), endsAt: 0, mode: 'game' });
const ids = PLAYERS.map((p) => p.id);

// ------------------------------------------------------------ rendu
const out = $('#out') as HTMLCanvasElement;
out.width = W;
out.height = H;
const g2 = out.getContext('2d')!;
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W, H, false);
renderer.setClearColor(0x000000, 0);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;

const hud = document.createElement('div'); // le HUD HTML des scènes n'est pas affiché dans le trailer

type AnyScene = { view3d: any; update(s: any): void; tick(dt: number): void };
function render3d(scene: AnyScene) {
  const cam = scene.view3d.camera as THREE.PerspectiveCamera;
  if (Math.abs(cam.aspect - W / H) > 1e-3) {
    cam.aspect = W / H;
    cam.updateProjectionMatrix();
  }
  renderer.render(scene.view3d.scene, cam);
  g2.drawImage(renderer.domElement, 0, 0, W, H);
}

// ------------------------------------------------------------ dessin 2D (fond, textes)
function felt() {
  const grd = g2.createRadialGradient(W / 2, H * 0.35, 100, W / 2, H / 2, W * 0.75);
  grd.addColorStop(0, '#17643f');
  grd.addColorStop(0.55, '#0e4a2d');
  grd.addColorStop(1, '#03120a');
  g2.fillStyle = grd;
  g2.fillRect(0, 0, W, H);
}
const ease = (x: number) => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3);
const back = (x: number) => {
  x = Math.max(0, Math.min(1, x));
  const c1 = 1.9;
  return 1 + (c1 + 1) * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};
function text(str: string, x: number, y: number, o: { size?: number; font?: string; color?: string; stroke?: string; align?: CanvasTextAlign; alpha?: number; scale?: number; glow?: string } = {}) {
  g2.save();
  g2.globalAlpha = o.alpha ?? 1;
  g2.translate(x, y);
  g2.scale(o.scale ?? 1, o.scale ?? 1);
  g2.font = `${o.size ?? 60}px ${o.font ?? 'Righteous, sans-serif'}`;
  g2.textAlign = o.align ?? 'center';
  g2.textBaseline = 'middle';
  g2.lineJoin = 'round';
  if (o.glow) {
    g2.shadowColor = o.glow;
    g2.shadowBlur = 30;
  }
  if (o.stroke !== 'none') {
    g2.lineWidth = (o.size ?? 60) * 0.16;
    g2.strokeStyle = o.stroke ?? '#1a0508';
    g2.strokeText(str, 0, 0);
  }
  g2.fillStyle = o.color ?? '#fdf6e3';
  g2.fillText(str, 0, 0);
  g2.restore();
}
/** Bandeau de sous-titre en bas : glisse depuis la gauche. */
function caption(str: string, lt: number, from = 0, sub?: string) {
  const k = ease((lt - from) / 0.35);
  if (k <= 0) return;
  const y = H - 150;
  g2.save();
  g2.globalAlpha = k;
  g2.translate((1 - k) * -120, 0);
  g2.fillStyle = 'rgba(20,4,10,.82)';
  g2.beginPath();
  g2.roundRect(120, y - 62, W - 240, sub ? 150 : 118, 26);
  g2.fill();
  g2.strokeStyle = '#e8c56a';
  g2.lineWidth = 4;
  g2.stroke();
  g2.restore();
  text(str, W / 2 + (1 - k) * -120, y - (sub ? 8 : 0), { size: 60, color: '#fdf6e3', alpha: k });
  if (sub) text(sub, W / 2 + (1 - k) * -120, y + 54, { size: 36, color: '#e8c56a', alpha: k, stroke: 'none', font: '"Josefin Sans", sans-serif' });
}
/** Gros texte qui « claque » au centre. */
function slam(str: string, lt: number, from: number, y = H * 0.42, color = '#ffd23a', size = 150) {
  const k = (lt - from) / 0.45;
  if (k <= 0) return;
  text(str, W / 2, y, { size, color, scale: back(k), alpha: Math.min(1, k * 3), glow: color });
}
function step(n: number, lt: number) {
  const k = ease(lt / 0.3);
  g2.save();
  g2.globalAlpha = k;
  g2.fillStyle = '#e8c56a';
  g2.beginPath();
  g2.arc(110, 110, 52, 0, Math.PI * 2);
  g2.fill();
  g2.restore();
  text(String(n), 110, 114, { size: 64, color: '#2a1500', stroke: 'none', alpha: k });
}
function logo(x: number, y: number, size: number, alpha = 1, scale = 1) {
  g2.save();
  g2.globalAlpha = alpha;
  g2.translate(x, y);
  g2.scale(scale, scale);
  g2.font = `${size}px Limelight, serif`;
  g2.textBaseline = 'middle';
  const a = 'CASIN';
  const b = 'HOLIC';
  const wa = g2.measureText(a).width;
  const wb = g2.measureText(b).width;
  const x0 = -(wa + wb) / 2;
  g2.lineWidth = size * 0.1;
  g2.strokeStyle = '#1a0508';
  g2.strokeText(a, x0, 0);
  g2.strokeText(b, x0 + wa, 0);
  g2.shadowColor = '#ffb020';
  g2.shadowBlur = 40;
  g2.fillStyle = '#f3d98d';
  g2.fillText(a, x0, 0);
  g2.shadowColor = '#e0354f';
  g2.fillStyle = '#ff4d6d';
  g2.fillText(b, x0 + wa, 0);
  g2.restore();
}
function vignette(a: number) {
  g2.fillStyle = `rgba(0,0,0,${a})`;
  g2.fillRect(0, 0, W, H);
}

// avatars dessinés en canvas (SVG → image)
const avatarImg = new Map<string, HTMLImageElement>();
async function loadAvatars() {
  await Promise.all(
    AVATAR_IDS.map(
      (id) =>
        new Promise<void>((res) => {
          const img = new Image();
          img.onload = () => res();
          img.onerror = () => res();
          img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(avatarSvg(id as AvatarId));
          avatarImg.set(id, img);
        }),
    ),
  );
}
function avatar(id: string, color: string, x: number, y: number, r: number) {
  g2.save();
  g2.beginPath();
  g2.arc(x, y, r, 0, Math.PI * 2);
  g2.fillStyle = color;
  g2.fill();
  g2.clip();
  const img = avatarImg.get(id);
  if (img) g2.drawImage(img, x - r, y - r, r * 2, r * 2);
  g2.restore();
  g2.beginPath();
  g2.arc(x, y, r, 0, Math.PI * 2);
  g2.lineWidth = 6;
  g2.strokeStyle = color;
  g2.stroke();
}

// ------------------------------------------------------------ scènes réelles du jeu
let roulette: Roulette3DScene;
let bouchon: Bouchon3DScene;
let course: Course3DScene;
let blackjack: Blackjack3DScene;
let slots: Slots3DScene;

function makeRace() {
  // le gros outsider (couloir 6) gagne sur le fil : effet garanti
  const order = [5, 1, 0, 3, 2, 4];
  const times = HORSES.map((_, h) => 3.0 + order.indexOf(h) * 0.16 + (h === 5 ? 0 : 0.05));
  const STEPS = 30;
  const profiles = HORSES.map((_, h) => {
    const sp: number[] = [];
    for (let j = 0; j < STEPS; j++) {
      let v = 0.9 + Math.sin(j * 0.7 + h * 2) * 0.25;
      if (h === 5) v *= 0.55 + (1.2 * j) / STEPS; // remontée fantastique
      sp.push(v);
    }
    const tot = sp.reduce((a, b) => a + b, 0);
    let acc = 0;
    return [0, ...sp.map((v) => (acc += v) / tot)];
  });
  return { order, times, profiles, duration: Math.max(...times) };
}
const ODDS = [{ p: 0.3, payout: 1 }, { p: 0.24, payout: 1 }, { p: 0.18, payout: 2 }, { p: 0.13, payout: 3 }, { p: 0.09, payout: 4 }, { p: 0.06, payout: 'culsec' }];

const slotsGame = (o: any) => ({ phase: 'turn', turn: 1, round: 1, rounds: 4, order: ids, cagnotte: { a: 2, b: 0, c: 1, d: 0 }, active: 'b', votes: {}, voteResults: {}, result: null, doubleOffered: false, coin: null, ...o });
const C = (r: string, s: string) => ({ r, s });

interface Seg { t0: number; t1: number; scene?: () => AnyScene | null; enter?: () => void; cues?: [number, () => void][]; draw?: (lt: number) => void }
const SEGS: Seg[] = [
  // 1. intro : la machine à sous + logo
  {
    t0: 0, t1: 3.8,
    scene: () => slots,
    enter: () => slots.update(base(slotsGame({}))),
    cues: [
      [0.5, () => slots.update(base(slotsGame({ phase: 'spin', reels: ['beer', 'beer', 'beer'], spinMs: 2400, tease: false })))],
      [3.0, () => slots.update(base(slotsGame({ phase: 'result', reels: ['beer', 'beer', 'beer'], result: { kind: 'triple', label: '' } })))],
    ],
    draw: (lt) => {
      vignette(Math.max(0.25, 1 - lt * 1.2));
      logo(W / 2, 170, 150, Math.min(1, lt * 2), back(lt / 0.6));
      if (lt > 1.1) text('Le casino où l’on mise…', W / 2, 300, { size: 58, alpha: ease((lt - 1.1) / 0.4) });
      if (lt > 2.0) slam('…des GORGÉES 🍺', lt, 2.0, H - 170, '#ffd23a', 110);
    },
  },
  // 2. le principe : une télé + vos téléphones
  {
    t0: 3.8, t1: 7.6,
    draw: (lt) => {
      felt();
      // la télé
      const k = back(lt / 0.5);
      g2.save();
      g2.translate(W / 2, 400);
      g2.scale(k * 0.82, k * 0.82);
      g2.fillStyle = '#111';
      g2.beginPath();
      g2.roundRect(-430, -250, 860, 500, 26);
      g2.fill();
      g2.strokeStyle = '#e8c56a';
      g2.lineWidth = 8;
      g2.stroke();
      const sg = g2.createLinearGradient(0, -230, 0, 230);
      sg.addColorStop(0, '#17643f');
      sg.addColorStop(1, '#0a3a22');
      g2.fillStyle = sg;
      g2.fillRect(-405, -225, 810, 450);
      g2.fillStyle = '#333';
      g2.fillRect(-60, 250, 120, 40);
      g2.restore();
      if (lt > 0.3) logo(W / 2, 370, 80, ease((lt - 0.3) / 0.4));
      if (lt > 0.6) text('📺', W / 2, 460, { size: 80, stroke: 'none', alpha: ease((lt - 0.6) / 0.3) });
      // les téléphones qui arrivent avec les avatars
      PLAYERS.forEach((p, i) => {
        const tt = lt - 0.9 - i * 0.25;
        if (tt <= 0) return;
        const e = back(tt / 0.45);
        const x = [190, 390, W - 390, W - 190][i];
        const y = [560, 610, 610, 560][i] + (1 - e) * 500;
        g2.save();
        g2.translate(x, y);
        g2.rotate([-0.12, -0.05, 0.05, 0.12][i]);
        g2.fillStyle = '#120207';
        g2.beginPath();
        g2.roundRect(-85, -150, 170, 300, 26);
        g2.fill();
        g2.strokeStyle = '#e8c56a';
        g2.lineWidth = 5;
        g2.stroke();
        g2.restore();
        avatar(p.avatar, p.color, x, y - 40, 52);
        text(p.name, x, y + 50, { size: 34, color: p.color });
        if (tt > 0.6) text('✔ PRÊT', x, y + 100, { size: 26, color: '#3fd68c', stroke: 'none', alpha: ease((tt - 0.6) / 0.3) });
      });
      caption('Une télé + vos téléphones = un casino dans le salon', lt, 0.4, 'Scanne le QR code, choisis ton perso, appuie sur PRÊT !');
    },
  },
  // 3. roulette
  {
    t0: 7.6, t1: 12.0,
    scene: () => roulette,
    enter: () => {
      const bets = [{ pid: 'b', key: 'n17', amount: 1 }, { pid: 'a', key: 'rouge', amount: 2 }, { pid: 'c', key: 'd2', amount: 1 }, { pid: 'd', key: 'pair', amount: 2 }];
      roulette.update(base({ phase: 'bet', spin: 1, rounds: 3, bets, locked: ids, history: [4, 32, 0], outcomes: null }));
      (roulette as any).__bets = bets;
    },
    cues: [
      [0.15, () => roulette.update(base({ phase: 'spin', spin: 1, rounds: 3, bets: (roulette as any).__bets, locked: ids, history: [4, 32, 0], result: 17, color: 'noir', spinMs: 3500, spinElapsed: 0, outcomes: null }))],
      [3.75, () => roulette.update(base({ phase: 'result', spin: 1, rounds: 3, bets: (roulette as any).__bets, locked: ids, history: [4, 32, 0], result: 17, color: 'noir', outcomes: { b: { give: 0, drink: 0, culsec: 1, details: [] } } }))],
    ],
    draw: (lt) => {
      step(1, lt);
      if (lt < 3.7) caption('Misez vos gorgées sur la roulette 🎡', lt, 0.1, '1 jeton = 1 gorgée · plus c’est risqué, plus ça paie');
      else {
        slam('17 NOIR !', lt, 3.75, H * 0.3, '#fdf6e3', 140);
        caption('Max avait tout misé sur le 17 → CUL SEC à offrir 🥃', lt, 3.9);
      }
    },
  },
  // 4. le bouchon
  {
    t0: 12.0, t1: 16.2,
    scene: () => bouchon,
    enter: () => {
      bouchon.update(base({ phase: 'rising', round: 1, rounds: 2, k: 0.36, risingElapsed: 0, participants: ['a', 'b', 'c', 'd'], cashed: {}, bets: { a: 1, b: 2, c: 2, d: 1 }, locked: ids, holding: ids, history: [], daredevil: null }));
    },
    cues: [
      [1.4, () => bouchon.update(base({ phase: 'rising', round: 1, rounds: 2, k: 0.36, participants: ['a', 'b', 'c', 'd'], cashed: { a: 1.66 }, bets: { a: 1, b: 2, c: 2, d: 1 }, locked: ids, holding: ['b', 'c', 'd'], history: [], daredevil: null }))],
      [2.3, () => bouchon.update(base({ phase: 'rising', round: 1, rounds: 2, k: 0.36, participants: ['a', 'b', 'c', 'd'], cashed: { a: 1.66, b: 2.29 }, bets: { a: 1, b: 2, c: 2, d: 1 }, locked: ids, holding: ['c', 'd'], history: [], daredevil: null }))],
      [3.0, () => bouchon.update(base({ phase: 'crashed', round: 1, rounds: 2, k: 0.36, participants: ['a', 'b', 'c', 'd'], cashed: { a: 1.66, b: 2.29 }, crashAt: (bouchon as any).m || 2.9, bets: { a: 1, b: 2, c: 2, d: 1 }, locked: ids, holding: [], history: [], daredevil: 'b', outcome: {} }))],
    ],
    draw: (lt) => {
      step(2, lt);
      const m = (bouchon as any).m as number;
      if (lt < 3.0) {
        const col = m < 1.5 ? '#fdf6e3' : m < 2.5 ? '#ffd23a' : '#ff6a3a';
        text(`×${m.toFixed(2)}`, W / 2, 170, { size: 150 + Math.sin(lt * 30) * 4 * m, color: col, glow: col });
        caption('Garde le pouce appuyé… le multiplicateur grimpe 👆', lt, 0.1, 'Lâche à temps = tu distribues mise × multiplicateur');
      } else {
        slam('POP ! 💥', lt, 3.0, 200, '#ff2244', 160);
        caption('Inès a lâché trop tard : elle BOIT 😵', lt, 3.15);
      }
    },
  },
  // 5. la course
  {
    t0: 16.2, t1: 20.6,
    scene: () => course,
    enter: () => {
      const race = makeRace();
      (course as any).__race = race;
      const bets = [{ pid: 'a', horse: 0, amount: 2 }, { pid: 'b', horse: 1, amount: 3 }, { pid: 'c', horse: 3, amount: 1 }, { pid: 'd', horse: 5, amount: 1 }];
      course.update(base({ phase: 'race', round: 1, rounds: 2, race, raceElapsed: 0, odds: ODDS, bets, locked: ids, outcome: null }));
      (course as any).__bets = bets;
      sfx.fanfare();
    },
    cues: [[3.6, () => course.update(base({ phase: 'result', round: 1, rounds: 2, race: (course as any).__race, odds: ODDS, bets: (course as any).__bets, locked: ids, outcome: { d: { give: 0, drink: 0, culsec: 1 } } }))]],
    draw: (lt) => {
      step(3, lt);
      if (lt < 3.4) caption('Pariez sur le bon canasson 🏇', lt, 0.1, 'Plus la cote est grosse, plus ça rapporte');
      else {
        slam('LE TOCARD GAGNE !', lt, 3.4, H * 0.28, '#c77dff', 120);
        caption('Tom avait parié dessus : CUL SEC pour qui il veut 🥃', lt, 3.55);
      }
    },
  },
  // 6. black jack
  {
    t0: 20.6, t1: 24.8,
    scene: () => blackjack,
    enter: () => {
      const hands = [
        { pid: 'a', cards: [C('A', '♠'), C('K', '♥')], bet: 2, status: 'blackjack', doubled: false, total: 21, soft: true },
        { pid: 'b', cards: [C('10', '♦'), C('6', '♣')], bet: 1, status: 'play', doubled: false, total: 16, soft: false },
        { pid: 'c', cards: [C('9', '♥'), C('9', '♠')], bet: 3, status: 'play', doubled: false, total: 18, soft: false },
      ];
      (blackjack as any).__hands = hands;
      blackjack.update(base({ phase: 'deal', round: 1, rounds: 2, bets: [], locked: ids, hands, dealer: { cards: [C('7', '♣'), null], total: 7, blackjack: false }, active: null, outcome: null }));
    },
    cues: [
      [3.0, () => {
        const hands = (blackjack as any).__hands;
        blackjack.update(base({ phase: 'result', round: 1, rounds: 2, bets: [], locked: ids, hands, dealer: { cards: [C('7', '♣'), C('Q', '♦')], total: 17, blackjack: false }, active: null, outcome: { a: { give: 4, drink: 0, result: 'blackjack' }, b: { give: 0, drink: 1, result: 'lose' }, c: { give: 2, drink: 0, result: 'win' } } }));
      }],
    ],
    draw: (lt) => {
      step(4, lt);
      // étiquettes des joueurs (projetées depuis la table 3D, repère 1600×900 → 1920×1080)
      for (const h of (blackjack as any).__hands ?? []) {
        if (!(blackjack as any).seats.has(h.pid)) continue;
        const pos = (blackjack as any).labelPos(h.pid);
        const p = ctx.player(h.pid);
        const x = pos.x * (W / 1600);
        const y = pos.y * (H / 900) + 30;
        avatar(p.avatar, p.color, x - 70, y, 30);
        text(p.name, x + 10, y, { size: 36, color: p.color, align: 'left' });
      }
      if (lt < 3.0) caption('Black Jack : carte ou stop ? Battez la banque 🃏', lt, 0.1, 'Au-dessus de 21 ? Tu sautes… et tu bois');
      else {
        slam('BLACK JACK ⭐', lt, 3.0, H * 0.25, '#ffd23a', 130);
        caption('Léa distribue sa mise ×2 😎', lt, 3.15);
      }
    },
  },
  // 7. jackpot à la machine à sous
  {
    t0: 24.8, t1: 28.0,
    scene: () => slots,
    enter: () => slots.update(base(slotsGame({ turn: 2, active: 'c' }))),
    cues: [
      [0.1, () => slots.update(base(slotsGame({ phase: 'spin', turn: 2, active: 'c', reels: ['seven', 'seven', 'seven'], spinMs: 2300, tease: true })))],
      [2.45, () => slots.update(base(slotsGame({ phase: 'result', turn: 2, active: 'c', reels: ['seven', 'seven', 'seven'], result: { kind: 'jackpot', label: '777 JACKPOT !' } })))],
    ],
    draw: (lt) => {
      step(5, lt);
      if (lt < 2.45) caption('Machine à sous : chacun tire le levier sur son tél 🎰', lt, 0.05);
      else {
        slam('777 JACKPOT !', lt, 2.45, H * 0.2, '#ffd23a', 140);
        caption('Inès vole la moitié de la cagnotte du leader 🤑', lt, 2.6);
      }
    },
  },
  // 8. fin
  {
    t0: 28.0, t1: DURATION + 0.5,
    draw: (lt) => {
      felt();
      logo(W / 2, 360, 170, Math.min(1, lt * 2.5), back(lt / 0.5));
      if (lt > 0.4) text('Le party game casino à boire', W / 2, 520, { size: 62, alpha: ease((lt - 0.4) / 0.3) });
      if (lt > 0.7) text('2 à 12 joueurs · gratuit · directement dans le navigateur', W / 2, 610, { size: 40, color: '#e8c56a', stroke: 'none', font: '"Josefin Sans", sans-serif', alpha: ease((lt - 0.7) / 0.3) });
      PLAYERS.forEach((p, i) => avatar(p.avatar, p.color, W / 2 - 240 + i * 160, 770, 52 * ease((lt - 0.9 - i * 0.1) / 0.3)));
      if (lt > 1.2) text('À consommer avec modération 💧', W / 2, 920, { size: 30, color: '#b7c4b5', stroke: 'none', font: '"Josefin Sans", sans-serif', alpha: ease((lt - 1.2) / 0.3) });
      if (lt > 1.6) vignette(Math.min(1, (lt - 1.6) / 0.5));
    },
  },
];

// ------------------------------------------------------------ musique (synthétisée, swing casino)
function startMusic(ac: AudioContext, out: AudioNode) {
  const bus = ac.createGain();
  bus.gain.value = 0.55;
  bus.connect(out);
  const t0 = ac.currentTime + 0.05;
  const bpm = 124;
  const beat = 60 / bpm;
  const noise = ac.createBuffer(1, ac.sampleRate * 0.3, ac.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const note = (f: number, t: number, dur: number, type: OscillatorType, vol: number, cutoff = 3000) => {
    const o = ac.createOscillator();
    const gn = ac.createGain();
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = cutoff;
    o.type = type;
    o.frequency.value = f;
    gn.gain.setValueAtTime(0, t);
    gn.gain.linearRampToValueAtTime(vol, t + 0.01);
    gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(lp).connect(gn).connect(bus);
    o.start(t);
    o.stop(t + dur + 0.05);
  };
  const hit = (t: number, vol: number, hp: number, dur: number) => {
    const s = ac.createBufferSource();
    s.buffer = noise;
    const f = ac.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = hp;
    const gn = ac.createGain();
    gn.gain.setValueAtTime(vol, t);
    gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(gn).connect(bus);
    s.start(t);
    s.stop(t + dur);
  };
  const kick = (t: number) => {
    const o = ac.createOscillator();
    const gn = ac.createGain();
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.18);
    gn.gain.setValueAtTime(0.9, t);
    gn.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    o.connect(gn).connect(bus);
    o.start(t);
    o.stop(t + 0.3);
  };
  // Am – F – C – G, basse sautillante + accords staccato + charleston swing
  const prog = [[220, 261.6, 329.6], [174.6, 220, 261.6], [130.8, 164.8, 196], [196, 246.9, 293.7]];
  const bass = [110, 87.3, 65.4, 98];
  const bars = Math.ceil(DURATION / (beat * 4)) + 1;
  for (let b = 0; b < bars; b++) {
    const ch = prog[b % 4];
    for (let q = 0; q < 4; q++) {
      const t = t0 + (b * 4 + q) * beat;
      if (t - t0 > DURATION - 0.3) continue;
      const intro = t - t0 < 3.6;
      kick(t);
      if (!intro && q % 2 === 1) hit(t, 0.35, 1500, 0.15);
      hit(t + beat * 0.66, 0.12, 7000, 0.05);
      hit(t, 0.08, 8000, 0.04);
      note(bass[b % 4] * (q % 2 ? 2 : 1), t, beat * 0.9, 'sawtooth', 0.22, 600);
      if (!intro) for (const f of ch) note(f * 2, t + beat * 0.5, 0.12, 'square', 0.035, 2500);
      if (!intro && q === 0) note(ch[2] * 4, t, beat * 1.5, 'triangle', 0.06, 5000);
    }
  }
  const end = t0 + DURATION;
  bus.gain.setValueAtTime(0.55, end - 1.5);
  bus.gain.linearRampToValueAtTime(0, end);
}

// ------------------------------------------------------------ boucle principale
let start = 0;
let last = 0;
let segIdx = -1;
let firedCues = new Set<string>();
let running = false;
let onEnd: (() => void) | null = null;

function frame(now: number) {
  if (!running) return;
  const t = (now - start) / 1000;
  const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
  last = now;
  const i = SEGS.findIndex((s) => t >= s.t0 && t < s.t1);
  if (i !== segIdx && i >= 0) {
    segIdx = i;
    SEGS[i].enter?.();
  }
  const seg = SEGS[Math.max(0, i)];
  const lt = t - seg.t0;
  for (const [ct, fn] of seg.cues ?? []) {
    const k = `${segIdx}:${ct}`;
    if (lt >= ct && !firedCues.has(k)) {
      firedCues.add(k);
      fn();
    }
  }
  felt();
  const sc = seg.scene?.();
  if (sc) {
    sc.tick(dt);
    render3d(sc);
  }
  seg.draw?.(lt);
  // petite transition « flash doré » entre les séquences
  const edge = Math.min(lt, seg.t1 - t);
  if (edge < 0.12 && t > 0.2 && t < DURATION - 0.6) {
    g2.fillStyle = `rgba(255,230,160,${(0.12 - edge) * 3})`;
    g2.fillRect(0, 0, W, H);
  }
  if (t >= DURATION) {
    running = false;
    onEnd?.();
    return;
  }
  requestAnimationFrame(frame);
}

async function setup() {
  await Promise.race([Promise.all(['60px Righteous', '60px Limelight', '30px "Josefin Sans"'].map((f) => document.fonts.load(f))), new Promise((r) => setTimeout(r, 2500))]);
  await loadAvatars();
  roulette = new Roulette3DScene(ctx, hud);
  bouchon = new Bouchon3DScene(ctx, hud);
  course = new Course3DScene(ctx, hud);
  blackjack = new Blackjack3DScene(ctx, hud);
  slots = new Slots3DScene(ctx, hud);
  // cadrage 16:9 du trailer : bouteille centrée entre le multiplicateur et le sous-titre
  bouchon.view3d.camera.position.set(0, 3.6, 14.4);
  bouchon.view3d.camera.lookAt(0, 2.35, 0);
  // image d'attente
  felt();
  logo(W / 2, H / 2, 160);
}

function play(record: boolean) {
  $('#ui').classList.add('hidden');
  const { ctx: ac, master } = audioTap();
  let rec: MediaRecorder | null = null;
  const chunks: Blob[] = [];
  if (record) {
    const dest = ac.createMediaStreamDestination();
    master.connect(dest);
    const stream = out.captureStream(30);
    dest.stream.getAudioTracks().forEach((tr) => stream.addTrack(tr));
    const want = new URLSearchParams(location.search).get('format');
    const types = want === 'mp4' ? ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4'] : ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
    const mimeType = types.find((m) => MediaRecorder.isTypeSupported(m)) ?? '';
    rec = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 10_000_000, audioBitsPerSecond: 192_000 });
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = async () => {
      const type = rec!.mimeType || mimeType || 'video/webm';
      const blob = new Blob(chunks, { type });
      const ext = type.includes('mp4') ? 'mp4' : 'webm';
      const a = $('#dl') as HTMLAnchorElement;
      a.href = URL.createObjectURL(blob);
      a.download = `casinholic-trailer.${ext}`;
      a.textContent = `⬇ Télécharger la vidéo (${ext.toUpperCase()}, ${(blob.size / 1e6).toFixed(1)} Mo)`;
      a.hidden = false;
      $('#ui').classList.remove('hidden');
      // option : envoi automatique vers un récepteur local (?upload=http://localhost:4300/save)
      const up = new URLSearchParams(location.search).get('upload');
      let upload = 'none';
      if (up) upload = await fetch(`${up}?ext=${ext}`, { method: 'POST', body: blob }).then((r) => `HTTP ${r.status}`).catch((e) => String(e));
      (window as any).__trailerDone = { ext, size: blob.size, upload, chunks: chunks.length };
    };
    rec.start(500);
  }
  startMusic(ac, master);
  segIdx = -1;
  firedCues = new Set();
  start = last = performance.now();
  running = true;
  onEnd = () => {
    if (rec) setTimeout(() => rec!.stop(), 300);
    else $('#ui').classList.remove('hidden');
  };
  requestAnimationFrame(frame);
}

setup().then(() => {
  $('#play').onclick = () => play(false);
  $('#rec').onclick = () => play(true);
  (window as any).__trailer = { play };
});
