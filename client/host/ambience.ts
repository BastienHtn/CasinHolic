// Petits événements de décor sur le tapis de l'accueil (salon) : un jeton qui roule sur la tranche puis se couche,
// des billets jetés sur la table, une carte qui glisse sur le feutre. Uniquement des éléments DOM transformés
// (composités par le GPU), un seul événement à la fois, rien du tout hors du salon.
import gsap from 'gsap';

const svgUrl = (s: string) => `url("data:image/svg+xml,${encodeURIComponent(s)}")`;

const CHIPS = [
  { base: '#b3122e', dark: '#6e0a1b', inner: '#8d0d22' }, // rouge
  { base: '#1d4fa8', dark: '#102c61', inner: '#163d85' }, // bleu
  { base: '#1c1c1f', dark: '#08080a', inner: '#111114' }, // noir
  { base: '#1d7a44', dark: '#0e4426', inner: '#165f35' }, // vert
];
const cream = '#f4ecd8';

function chipFace(c: (typeof CHIPS)[number]) {
  const spots = [0, 60, 120, 180, 240, 300].map((a) => `<rect x="-7" y="-50" width="14" height="13" rx="1" transform="rotate(${a})"/>`).join('');
  return svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-50 -50 100 100"><circle r="50" fill="${c.base}"/><g fill="${cream}">${spots}</g>
    <circle r="35" fill="none" stroke="${cream}" stroke-width="2" stroke-dasharray="4 3"/><circle r="28" fill="${c.inner}" stroke="#e8c56a" stroke-width="2.4"/>
    <text y="11" text-anchor="middle" font-size="31" font-family="Limelight,Righteous,serif" fill="#e8c56a">$</text></svg>`);
}
function chipEdge(c: (typeof CHIPS)[number]) {
  const spots = [0, 60, 120, 180, 240, 300].map((a) => `<rect x="-7" y="-50" width="14" height="10" transform="rotate(${a})"/>`).join('');
  return svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-50 -50 100 100"><circle r="50" fill="${c.dark}"/><g fill="#b8ad97">${spots}</g></svg>`);
}
const BILL = svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 130 60"><rect width="130" height="60" rx="3" fill="#d4e6c3"/>
  <g stroke="#9cc28c" stroke-width=".8">${Array.from({ length: 12 }, (_, i) => `<path d="M${8 + i * 10} 6 q5 24 0 48" fill="none"/>`).join('')}</g>
  <rect x="4" y="4" width="122" height="52" rx="2" fill="none" stroke="#3f7a4a" stroke-width="2"/>
  <ellipse cx="65" cy="30" rx="16" ry="19" fill="#b6d8a6" stroke="#3f7a4a" stroke-width="1.5"/>
  <text x="65" y="39" font-size="25" text-anchor="middle" fill="#2e5e38" font-family="Limelight,Righteous,serif">$</text>
  <g font-family="Righteous,sans-serif" font-size="12" fill="#2e5e38"><text x="10" y="19">100</text><text x="120" y="51" text-anchor="end">100</text></g></svg>`);

const RANKS = ['A', 'K', 'Q', 'J', '10', '7'];
const SUITS = [{ s: '♠', red: false }, { s: '♥', red: true }, { s: '♦', red: true }, { s: '♣', red: false }];

const CSS = `
#ambience{position:absolute;inset:0;z-index:3;pointer-events:none;overflow:hidden;perspective:1400px}
#ambience>*{position:absolute;left:0;top:0;will-change:transform,opacity}
.amb-chip{width:60px;height:60px;transform-style:preserve-3d}
.amb-chip>i{position:absolute;inset:0;border-radius:50%;background-size:100% 100%}
.amb-chip>i{background-image:var(--edge)}.amb-chip>i.f{background-image:var(--face)}
.amb-shadow{border-radius:50%;background:radial-gradient(closest-side,rgba(0,0,0,.5),rgba(0,0,0,.25) 60%,transparent)}
.amb-bill{width:130px;height:60px;background-size:100% 100%;border-radius:3px}
.amb-card{width:74px;height:104px;border-radius:7px;background:#fbf8f1;border:1px solid #d9d2c3;box-shadow:0 2px 5px rgba(0,0,0,.45);
  font:700 17px/1 Georgia,serif;color:#16161a}
.amb-card.red{color:#c3102c}
.amb-card b{position:absolute;left:6px;top:6px;text-align:center;font-weight:700}
.amb-card b+b{left:auto;top:auto;right:6px;bottom:6px;transform:rotate(180deg)}
.amb-card span{position:absolute;inset:0;display:grid;place-items:center;font-size:44px}
`;

type Pt = { x: number; y: number };

export function createAmbience(stage: HTMLElement, opts: { eco?: boolean } = {}) {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const layer = document.createElement('div');
  layer.id = 'ambience';
  stage.insertBefore(layer, stage.querySelector('#overlay'));

  let active = false;
  let next: gsap.core.Tween | null = null;
  let last = '';
  const live = new Set<{ kill: () => void }>();

  const size = () => ({ w: stage.offsetWidth, h: stage.offsetHeight });
  /** Zones libres du tapis : pas sous un panneau du salon (l'élément doit se voir en s'arrêtant). */
  function freeSpot(m: number): Pt | null {
    const { w, h } = size();
    const sr = stage.getBoundingClientRect();
    const k = sr.width / (stage.offsetWidth || 1); // zoom CSS
    const rects = [...document.querySelectorAll('#overlay .panel')].map((p) => {
      const r = p.getBoundingClientRect();
      return { l: (r.left - sr.left) / k - m, t: (r.top - sr.top) / k - m, r: (r.right - sr.left) / k + m, b: (r.bottom - sr.top) / k + m };
    });
    for (let i = 0; i < 60; i++) {
      const p = { x: m + Math.random() * (w - 2 * m), y: m + Math.random() * (h - 2 * m) };
      if (!rects.some((r) => p.x > r.l && p.x < r.r && p.y > r.t && p.y < r.b)) return p;
    }
    return null;
  }
  /** Point hors champ, du côté d'où vient l'objet. */
  function offscreenFrom(to: Pt, angle: number, pad: number): Pt {
    const { w, h } = size();
    const dx = -Math.cos(angle), dy = -Math.sin(angle);
    const tx = dx > 0 ? (w + pad - to.x) / dx : dx < 0 ? (-pad - to.x) / dx : Infinity;
    const ty = dy > 0 ? (h + pad - to.y) / dy : dy < 0 ? (-pad - to.y) / dy : Infinity;
    const t = Math.min(tx, ty);
    return { x: to.x + dx * t, y: to.y + dy * t };
  }
  /** Laisse l'objet posé environ 2 minutes puis l'efface. */
  function rest(els: HTMLElement[], tl: gsap.core.Timeline) {
    tl.to(els, { opacity: 0, duration: 1.2, ease: 'power1.in' }, '+=' + (120 + Math.random() * 5));
    tl.add(() => done());
    const item = { kill: () => { tl.kill(); els.forEach((e) => e.remove()); } };
    const done = () => { item.kill(); live.delete(item); };
    live.add(item);
  }

  // ---------------------------------------------------------------- jeton
  function chip() {
    const R = 30, TH = 10; // TH : épaisseur (px), une couche par pixel
    const to = freeSpot(R + 20);
    if (!to) return;
    const c = CHIPS[(Math.random() * CHIPS.length) | 0];
    const s = Math.random() < 0.5 ? 1 : -1; // côté où il penche (et donc tourne)
    // Simulation à 60 i/s : roule en ralentissant, penche de plus en plus, tourne du côté où il penche,
    // puis « toupie » (précession de plus en plus rapide) et se couche à plat.
    const dt = 1 / 60, T1 = 2.6 + Math.random() * 1.2, T2 = 1.25;
    const v0 = 300 + Math.random() * 140;
    let best: { frames: number[][]; start: Pt } | null = null;
    for (let tryN = 0; tryN < 16; tryN++) {
      const frames: number[][] = [];
      let x = 0, y = 0, hd = Math.random() * Math.PI * 2, roll = 0, phi = 10, om = 0;
      for (let t = 0; t < T1; t += dt) {
        const u = t / T1, v = v0 * (1 - u);
        phi = 10 + 30 * u ** 2.4 + 3 * Math.sin(t * 8) * u;
        om = (s * v * Math.sin((phi * Math.PI) / 180)) / (5 * R);
        hd += om * dt;
        x += v * Math.cos(hd) * dt;
        y += v * Math.sin(hd) * dt;
        roll -= (v / R) * dt;
        frames.push([x, y, hd, phi, roll]);
      }
      const phi1 = phi, om1 = om;
      for (let t = 0; t <= T2; t += dt) {
        const u = Math.min(1, t / T2);
        phi = phi1 + (90 - phi1) * u ** 1.7;
        const w = om1 + s * 20 * u ** 1.3;
        hd += w * dt;
        roll -= s * w * 0.92 * dt; // le motif tourne à peine pendant la précession
        const drift = 40 * (1 - u) ** 2;
        x += drift * Math.cos(hd) * dt;
        y += drift * Math.sin(hd) * dt;
        frames.push([x, y, hd, phi, roll]);
      }
      const end = frames[frames.length - 1];
      const start = { x: to.x - end[0], y: to.y - end[1] };
      const { w, h } = size();
      const out = Math.max(-start.x, start.x - w, -start.y, start.y - h);
      if (!best || out > Math.max(-best.start.x, best.start.x - w, -best.start.y, best.start.y - h)) best = { frames, start };
      if (out > R + 10) break;
    }
    const { frames, start } = best!;
    const shadow = document.createElement('div');
    shadow.className = 'amb-shadow';
    const el = document.createElement('div');
    el.className = 'amb-chip';
    const face = chipFace(c), edge = chipEdge(c);
    el.style.setProperty('--face', face);
    el.style.setProperty('--edge', edge);
    el.innerHTML = Array.from({ length: TH + 1 }, (_, i) => `<i class="${i === 0 || i === TH ? 'f' : ''}" style="transform:translateZ(${TH / 2 - i}px)"></i>`).join('');
    layer.append(shadow, el);
    const st = { f: 0 };
    const draw = () => {
      const [fx, fy, hd, phi, roll] = frames[Math.min(frames.length - 1, Math.round(st.f))];
      const th = 90 - s * phi; // inclinaison par rapport au tapis (90 = sur la tranche)
      const thr = (th * Math.PI) / 180;
      const x = start.x + fx, y = start.y + fy, hz = R * Math.abs(Math.sin(thr));
      el.style.transform = `translate3d(${x - R}px,${y - R}px,${hz}px) rotateZ(${hd}rad) rotateX(${th}deg) rotateZ(${roll}rad)`;
      const sw = 2 * R + 6, sh = 2 * R * Math.abs(Math.cos(thr)) + 8;
      shadow.style.transform = `translate(${x - sw / 2 + hz * 0.25}px,${y - sh / 2 + hz * 0.35}px) rotate(${hd}rad)`;
      shadow.style.width = sw + 'px';
      shadow.style.height = sh + 'px';
    };
    draw();
    const tl = gsap.timeline();
    tl.to(st, { f: frames.length - 1, duration: frames.length * dt, ease: 'none', onUpdate: draw });
    rest([el, shadow], tl);
  }

  // ---------------------------------------------------------------- billets
  function bills() {
    const to = freeSpot(70);
    if (!to) return;
    const n = 2 + ((Math.random() * 3) | 0);
    const { w, h } = size();
    // lancés depuis le bord le plus proche, comme par un joueur assis à la table
    const from = { x: to.x + (to.x < w / 2 ? -1 : 1) * 120, y: h + 140 };
    const els: HTMLElement[] = [];
    const tl = gsap.timeline();
    for (let i = 0; i < n; i++) {
      const b = document.createElement('div');
      b.className = 'amb-bill';
      b.style.backgroundImage = BILL;
      layer.appendChild(b);
      els.push(b);
      const land = { x: to.x + (Math.random() - 0.5) * 90 - 65, y: to.y + (Math.random() - 0.5) * 60 - 30 };
      const rot = (Math.random() - 0.5) * 70;
      const d = 0.75 + Math.random() * 0.25, at = i * 0.09;
      gsap.set(b, { x: from.x - 65 + (Math.random() - 0.5) * 60, y: from.y, rotation: rot - 160 + Math.random() * 60, scale: 1.9,
        rotationX: 50, boxShadow: '0 40px 30px rgba(0,0,0,.18)' });
      tl.to(b, { x: land.x, y: land.y, duration: d, ease: 'power2.out' }, at)
        .to(b, { scale: 1, duration: d, ease: 'power2.in' }, at) // retombe vers le tapis
        .to(b, { rotation: rot, duration: d + 0.25, ease: 'power3.out' }, at)
        .to(b, { rotationX: 0, duration: d, ease: 'sine.inOut' }, at)
        .to(b, { rotationY: 30, duration: d / 4, yoyo: true, repeat: 3, ease: 'sine.inOut' }, at) // le billet ondule en l'air
        .to(b, { boxShadow: '0 2px 4px rgba(0,0,0,.45)', duration: d, ease: 'power2.in' }, at)
        // une fois posé, il glisse encore un peu
        .to(b, { x: '+=' + (land.x - from.x) * 0.05, y: '+=' + (land.y - from.y) * 0.05, duration: 0.35, ease: 'power2.out' }, at + d);
    }
    rest(els, tl);
  }

  // ---------------------------------------------------------------- carte
  function card() {
    const to = freeSpot(70);
    if (!to) return;
    const r = RANKS[(Math.random() * RANKS.length) | 0], su = SUITS[(Math.random() * 4) | 0];
    const el = document.createElement('div');
    el.className = 'amb-card' + (su.red ? ' red' : '');
    el.innerHTML = `<b>${r}<br>${su.s}</b><b>${r}<br>${su.s}</b><span>${su.s}</span>`;
    layer.appendChild(el);
    const ang = Math.random() * Math.PI * 2;
    const from = offscreenFrom(to, ang, 120);
    const end = (Math.random() - 0.5) * 50;
    const spin = (Math.random() < 0.5 ? -1 : 1) * (360 + Math.random() * 200);
    gsap.set(el, { x: from.x - 37, y: from.y - 52, rotation: end - spin });
    const tl = gsap.timeline();
    const d = 1.1 + Math.random() * 0.4;
    tl.to(el, { x: to.x - 37, y: to.y - 52, duration: d, ease: 'power3.out' }, 0)
      .to(el, { rotation: end, duration: d * 1.05, ease: 'power3.out' }, 0);
    rest([el], tl);
  }

  const EVENTS: Record<string, () => void> = { chip, bills, card };
  function schedule(delay: number) {
    next?.kill();
    next = gsap.delayedCall(delay, () => {
      if (!active) return;
      if (live.size < 24) { // les objets restent ~2 min : on plafonne quand même
        const keys = Object.keys(EVENTS).filter((k) => k !== last);
        last = keys[(Math.random() * keys.length) | 0];
        EVENTS[last]();
      }
      schedule((opts.eco ? 7 : 5) + Math.random() * 4);
    });
  }

  return {
    setActive(on: boolean) {
      if (on === active) return;
      active = on;
      if (on) schedule(2);
      else {
        next?.kill();
        next = null;
        live.forEach((i) => i.kill());
        live.clear();
      }
    },
    /** Pour tester : déclenche un événement tout de suite. */
    trigger(kind: 'chip' | 'bills' | 'card') {
      EVENTS[kind]();
    },
  };
}
