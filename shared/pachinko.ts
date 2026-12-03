// Pachinko : plateau, clous, tulipes et physique de la bille. Partagé serveur / TV / téléphone.
// Le serveur simule chaque bille et envoie sa trajectoire : la TV (2D comme 3D) la rejoue telle quelle.

export const PACHI = {
  W: 600,
  H: 840,
  /** arc du haut : centre et rayon */
  cx: 300,
  cy: 300,
  R: 280,
  left: 20,
  right: 580,
  /** paroi qui sépare le couloir de lancement (à droite) du plateau */
  laneX: 544,
  laneTop: 316,
  floor: 800,
  ball: 7,
  pin: 3.5,
  balls: 10,
  /** une bille toutes les 1,5 s */
  interval: 1500,
  fps: 30,
};

export interface Tulip { x: number; y: number; points: number; label: string }
/** Les tulipes attrapent la bille qui tombe dans leur bouche. */
export const TULIPS: Tulip[] = [
  { x: 300, y: 470, points: 15, label: 'JACKPOT' },
  { x: 150, y: 330, points: 6, label: '6' },
  { x: 440, y: 330, points: 6, label: '6' },
];

/** Cases du bas, de gauche à droite (entre left et laneX). 0 = trou perdu. */
export const SLOTS = [1, 3, 0, 5, 0, 3, 1];
export const slotWidth = () => (PACHI.laneX - PACHI.left) / SLOTS.length;
export const slotX = (i: number) => PACHI.left + slotWidth() * (i + 0.5);

/** Clous en quinconce, en évitant les tulipes et les bords. */
function buildPins() {
  const pins: [number, number][] = [];
  const { cx, cy, R, left, laneX } = PACHI;
  for (let row = 0; row < 15; row++) {
    const y = 150 + row * 40;
    const off = row % 2 ? 22 : 0;
    for (let x = left + 26 + off; x < laneX - 14; x += 44) {
      if (y < cy && Math.hypot(x - cx, y - cy) > R - 24) continue;
      if (TULIPS.some((t) => Math.abs(x - t.x) < 36 && y > t.y - 40 && y < t.y + 30)) continue;
      if (y > 700) continue;
      pins.push([x, y]);
    }
  }
  // déflecteurs le long des parois : pas d'autoroute contre les bords
  for (let y = 170; y <= 700; y += 40) {
    pins.push([left + 11, y + 20], [laneX - 11, y]);
  }
  // lèvres des tulipes (deux clous de chaque côté de la bouche) + entonnoirs
  for (const t of TULIPS) {
    pins.push([t.x - 19, t.y - 2], [t.x + 19, t.y - 2], [t.x - 30, t.y - 22], [t.x + 30, t.y - 22]);
  }
  // séparateurs des cases du bas (petits clous en colonne)
  for (let i = 1; i < SLOTS.length; i++) {
    const x = PACHI.left + slotWidth() * i;
    for (let y = 740; y <= 790; y += 12) pins.push([x, y]);
  }
  return pins;
}
export const PINS = buildPins();

export type ShotEnd = { kind: 'tulip'; index: number } | { kind: 'slot'; index: number } | { kind: 'miss' };
export interface Shot { path: number[]; points: number; end: ShotEnd; power: number }

/**
 * Simule une bille lancée avec une puissance p (0..1).
 * Trop faible : elle retombe dans le couloir (raté). Sinon elle longe l'arc du haut et
 * ressort d'autant plus loin à gauche que la puissance est forte, puis rebondit sur les clous.
 */
export function simulateShot(power: number, rnd: () => number): Shot {
  const { cx, cy, R, ball, fps } = PACHI;
  const path: number[] = [];
  const push = (x: number, y: number) => path.push(Math.round(x * 10) / 10, Math.round(y * 10) / 10);
  const p = Math.max(0, Math.min(1, power));
  const laneMid = (PACHI.laneX + PACHI.right) / 2;
  const laneR = R - 18; // rayon de la gouttière le long de l'arc
  // 1) montée dans le couloir
  if (p < 0.12) {
    const top = 780 - (p / 0.12) * 380;
    const up = Math.round(fps * 0.5);
    for (let i = 0; i <= up; i++) push(laneMid, 800 - (800 - top) * Math.sin(((i / up) * Math.PI) / 2));
    for (let i = 1; i <= up; i++) push(laneMid, top + (800 - top) * (1 - Math.cos(((i / up) * Math.PI) / 2)));
    return { path, points: 0, end: { kind: 'miss' }, power: p };
  }
  const upFrames = Math.round(fps * 0.35);
  for (let i = 0; i <= upFrames; i++) push(laneMid, 800 - (800 - cy) * (i / upFrames));
  // 2) le long de l'arc (angle 0 = à droite, -π/2 = en haut, -π = à gauche)
  const exitA = -((12 + ((p - 0.12) / 0.88) * 158) * Math.PI) / 180;
  const arcLen = Math.abs(exitA) * laneR;
  const arcFrames = Math.max(4, Math.round((arcLen / 900) * fps));
  for (let i = 1; i <= arcFrames; i++) {
    const a = exitA * (i / arcFrames);
    push(cx + Math.cos(a) * laneR, cy + Math.sin(a) * laneR);
  }
  // 3) chute libre dans les clous
  let x = cx + Math.cos(exitA) * laneR;
  let y = cy + Math.sin(exitA) * laneR;
  const sp = 260 + rnd() * 60;
  let vx = Math.sin(exitA) * sp; // tangente dans le sens antihoraire (vers la gauche en haut)
  let vy = -Math.cos(exitA) * sp;
  const G = 900;
  const dt = 1 / 240;
  const per = 240 / fps;
  const hitD = ball + PACHI.pin;
  let step = 0;
  let still = 0;
  for (let t = 0; t < 12; t += dt) {
    vy += G * dt;
    vx *= 0.9995;
    x += vx * dt;
    y += vy * dt;
    // clous
    for (const [px, py] of PINS) {
      const dx = x - px;
      const dy = y - py;
      const d2 = dx * dx + dy * dy;
      if (d2 < hitD * hitD && d2 > 0.0001) {
        const d = Math.sqrt(d2);
        const nx = dx / d;
        const ny = dy / d;
        x = px + nx * hitD;
        y = py + ny * hitD;
        const vn = vx * nx + vy * ny;
        if (vn < 0) {
          const e = 0.42 + rnd() * 0.16;
          vx -= (1 + e) * vn * nx;
          vy -= (1 + e) * vn * ny;
          // petit écart imprévisible : deux billes identiques ne font jamais le même chemin
          const kick = (rnd() - 0.5) * 70;
          vx += -ny * kick;
          vy += nx * kick;
        }
      }
    }
    // arc du haut
    if (y < cy) {
      const dx = x - cx;
      const dy = y - cy;
      const d = Math.hypot(dx, dy);
      if (d > R - ball) {
        const nx = dx / d;
        const ny = dy / d;
        x = cx + nx * (R - ball);
        y = cy + ny * (R - ball);
        const vn = vx * nx + vy * ny;
        if (vn > 0) {
          vx -= 1.5 * vn * nx;
          vy -= 1.5 * vn * ny;
        }
      }
    }
    // bords
    if (x < PACHI.left + ball) {
      x = PACHI.left + ball;
      vx = Math.abs(vx) * 0.5;
    }
    if (x > PACHI.laneX - ball && y > PACHI.laneTop) {
      x = PACHI.laneX - ball;
      vx = -Math.abs(vx) * 0.5;
    }
    if (x > PACHI.right - ball) {
      x = PACHI.right - ball;
      vx = -Math.abs(vx) * 0.5;
    }
    // retombée dans le couloir de lancement : ratée
    if (x > PACHI.laneX && y > PACHI.laneTop) {
      for (let k = 0; k < 10; k++) push(laneMid, Math.min(800, y + k * 40));
      return { path, points: 0, end: { kind: 'miss' }, power: p };
    }
    // tulipes : la bille tombe dans la bouche
    for (let i = 0; i < TULIPS.length; i++) {
      const tl = TULIPS[i];
      if (vy > 0 && Math.abs(x - tl.x) < 12 && y > tl.y - 6 && y < tl.y + 8) {
        push(x, y);
        push(tl.x, tl.y + 6);
        push(tl.x, tl.y + 12);
        return { path, points: tl.points, end: { kind: 'tulip', index: i }, power: p };
      }
    }
    // cases du bas
    if (y > PACHI.floor) {
      const idx = Math.max(0, Math.min(SLOTS.length - 1, Math.floor((x - PACHI.left) / slotWidth())));
      push(x, y);
      push(slotX(idx), PACHI.floor + 18);
      return { path, points: SLOTS[idx], end: { kind: 'slot', index: idx }, power: p };
    }
    // bille coincée : petite pichenette
    if (Math.abs(vx) + Math.abs(vy) < 8) {
      still += dt;
      if (still > 0.3) {
        vx += (rnd() - 0.5) * 120;
        vy -= 40;
        still = 0;
      }
    } else still = 0;
    if (++step % per === 0) push(x, y);
  }
  push(x, y);
  return { path, points: 0, end: { kind: 'miss' }, power: p };
}

/** Durée de la trajectoire en ms. */
export const shotDuration = (s: { path: number[] }) => ((s.path.length / 2 - 1) / PACHI.fps) * 1000;

/** Gorgées distribuées par le podium d'une manche : 1er 3, 2e 2, 3e 1. */
/** Seul le meilleur score gagne : 1 gorgée à distribuer. */
export const PODIUM_SIPS = [3];
