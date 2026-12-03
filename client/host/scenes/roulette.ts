import { Container, Graphics } from 'pixi.js';
import gsap from 'gsap';
import { BETS, WHEEL_ORDER, numberColor, payoutLabel } from '../../../shared/game-data.ts';
import { sfx } from '../sfx.ts';
import { Scene, TITLE_FONT, clamp01, ease, esc, lerp, txt, type Ctx } from './base.ts';

const CX = 420;
const CY = 470;
const SLOT = (Math.PI * 2) / 37;
const R_OUT = 395;
const R_TRACK = 342;
const R_POCKET_OUT = 300;
const R_POCKET_IN = 218;
const R_REST = 238;
const CELL: Record<string, string> = { rouge: '#c8102e', noir: '#161616', vert: '#0a8a3a' };
const pocketAngle = (i: number) => i * SLOT - Math.PI / 2;

// ------------------------------------------------------------ disposition du tapis
const X0 = 850;
const Y0 = 175;
const CW = 52;
const CH = 64;
type Rect = { x: number; y: number; w: number; h: number };
function tapisRects(): Record<string, Rect> {
  const r: Record<string, Rect> = {};
  r.n0 = { x: X0, y: Y0, w: CW, h: CH * 3 };
  for (let n = 1; n <= 36; n++) r['n' + n] = { x: X0 + CW + (Math.ceil(n / 3) - 1) * CW, y: Y0 + (2 - ((n - 1) % 3)) * CH, w: CW, h: CH };
  for (let c = 1; c <= 3; c++) r['c' + c] = { x: X0 + CW * 13, y: Y0 + (3 - c) * CH, w: CW, h: CH };
  for (let s = 1; s <= 6; s++) r['s' + s] = { x: X0 + CW + (s - 1) * 2 * CW, y: Y0 + 3 * CH, w: 2 * CW, h: 46 };
  for (let d = 1; d <= 3; d++) r['d' + d] = { x: X0 + CW + (d - 1) * 4 * CW, y: Y0 + 3 * CH + 46, w: 4 * CW, h: 52 };
  ['manque', 'pair', 'rouge', 'noir', 'impair', 'passe'].forEach((k, i) => (r[k] = { x: X0 + CW + i * 2 * CW, y: Y0 + 3 * CH + 98, w: 2 * CW, h: 58 }));
  return r;
}
const RECTS = tapisRects();
/** Case d'un numéro (« n17 ») — attention, « noir » commence aussi par n. */
const isNum = (key: string) => /^n\d+$/.test(key);

export class RouletteScene extends Scene {
  wheel = new Container();
  pocketGlow = new Graphics();
  ball = new Container();
  tapisGlow = new Graphics();
  chips = new Container();
  badge = new Container();

  wheelAngle = 0;
  ballWorld = -Math.PI / 2;
  ballR = R_TRACK;
  mode: 'idle' | 'spin' | 'rest' = 'idle';
  spinKey = '';
  spinStart = 0;
  spinMs = 9000;
  target = 0;
  w0 = 0;
  W = 0;
  R = 0;
  rel0 = 0;
  lastPocket = 0;
  beats = new Set<number>();
  chipKeys = new Set<string>();
  resultShown = '';
  glowT = 0;
  /** Zoom sur la bille en fin de lancer : 0 = vue normale, 1 = gros plan. */
  zoomZ = 0;
  zone = new Container();
  restAt = 0;
  phase = '';

  constructor(ctx: Ctx, hud: HTMLDivElement) {
    super(ctx, hud);
    const n0 = this.root.children.length;
    this.drawBowl();
    this.drawWheel();
    this.drawBall();
    // la roue et la bille passent dans une « zone » qu'on peut zoomer (masque rond = le bol)
    const parts = this.root.children.slice(n0);
    parts.forEach((c) => this.zone.addChild(c));
    this.root.addChildAt(this.zone, n0);
    const m = new Graphics().circle(CX, CY, R_OUT + 12).fill('#fff');
    this.root.addChild(m);
    this.zone.mask = m;
    this.drawTapis();
    this.root.addChild(this.tapisGlow, this.chips, this.fx);
    this.badge.position.set(CX, CY);
    this.badge.visible = false;
    this.root.addChild(this.badge);
  }

  // ------------------------------------------------------------ dessin
  protected drawBowl() {
    const g = new Graphics();
    g.circle(CX, CY + 14, R_OUT + 10).fill({ color: '#000', alpha: 0.45 });
    g.circle(CX, CY, R_OUT).fill('#5b2a0e').stroke({ width: 8, color: '#d4a640' });
    g.circle(CX, CY, R_OUT - 16).fill('#6e3512');
    g.circle(CX, CY, R_TRACK + 22).fill('#1e0e04');
    g.circle(CX, CY, R_TRACK + 18).fill('#2b1507');
    g.circle(CX, CY, R_TRACK - 20).fill('#3a1a07');
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const x = CX + Math.cos(a) * (R_TRACK - 28);
      const y = CY + Math.sin(a) * (R_TRACK - 28);
      g.poly([x, y - 9, x + 6, y, x, y + 9, x - 6, y]).fill('#e8c060');
    }
    this.root.addChild(g);
  }

  protected drawWheel() {
    const g = new Graphics();
    g.circle(0, 0, R_POCKET_OUT + 8).fill('#c9a13b');
    WHEEL_ORDER.forEach((n, i) => {
      const a = pocketAngle(i);
      const a0 = a - SLOT / 2;
      const a1 = a + SLOT / 2;
      g.moveTo(Math.cos(a0) * R_POCKET_IN, Math.sin(a0) * R_POCKET_IN)
        .lineTo(Math.cos(a0) * R_POCKET_OUT, Math.sin(a0) * R_POCKET_OUT)
        .arc(0, 0, R_POCKET_OUT, a0, a1)
        .lineTo(Math.cos(a1) * R_POCKET_IN, Math.sin(a1) * R_POCKET_IN)
        .arc(0, 0, R_POCKET_IN, a1, a0, true)
        .closePath()
        .fill(CELL[numberColor(n)]);
    });
    WHEEL_ORDER.forEach((_, i) => {
      const a = pocketAngle(i) - SLOT / 2;
      g.moveTo(Math.cos(a) * R_POCKET_IN, Math.sin(a) * R_POCKET_IN).lineTo(Math.cos(a) * R_POCKET_OUT, Math.sin(a) * R_POCKET_OUT);
    });
    g.stroke({ width: 2, color: '#e8c060' });
    g.circle(0, 0, R_POCKET_IN + 24).stroke({ width: 2, color: '#e8c060', alpha: 0.6 });
    g.circle(0, 0, R_POCKET_IN).fill('#7a4a1f').stroke({ width: 4, color: '#c9a13b' });
    g.circle(0, 0, 165).fill('#8f5a28');
    g.circle(0, 0, 120).fill('#a56a32');
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2;
      g.moveTo(Math.cos(a) * 18, Math.sin(a) * 18).lineTo(Math.cos(a) * 140, Math.sin(a) * 140);
    }
    g.stroke({ width: 12, color: '#e8c060', cap: 'round' });
    for (let k = 0; k < 4; k++) g.circle(Math.cos((k * Math.PI) / 2) * 140, Math.sin((k * Math.PI) / 2) * 140, 12).fill('#ffe17a');
    g.circle(0, 0, 34).fill('#ffe17a').stroke({ width: 4, color: '#b8860b' });
    this.wheel.addChild(g);
    WHEEL_ORDER.forEach((n, i) => {
      const a = pocketAngle(i);
      const t = txt(String(n), { fontFamily: TITLE_FONT, fontSize: 21 });
      t.position.set(Math.cos(a) * 276, Math.sin(a) * 276);
      t.rotation = a + Math.PI / 2;
      this.wheel.addChild(t);
    });
    this.wheel.addChild(this.pocketGlow);
    this.wheel.position.set(CX, CY);
    this.root.addChild(this.wheel);
  }

  protected drawBall() {
    const g = new Graphics();
    g.circle(3, 4, 12).fill({ color: '#000', alpha: 0.4 });
    g.circle(0, 0, 12).fill('#f4f4f4');
    g.circle(-4, -4, 4).fill('#ffffff');
    this.ball.addChild(g);
    this.root.addChild(this.ball);
  }

  private drawTapis() {
    const g = new Graphics();
    g.roundRect(X0 - 18, Y0 - 18, CW * 14 + 36, 3 * CH + 156 + 36, 20).fill({ color: '#0a4d2c' }).stroke({ width: 4, color: '#d4a640' });
    const labels: { key: string; text: string; size: number; sub?: string }[] = [];
    for (const [key, r] of Object.entries(RECTS)) {
      const info = BETS[key];
      let fill = '#0d6b3d';
      if (isNum(key)) fill = CELL[numberColor(Number(key.slice(1)))];
      if (key === 'rouge') fill = CELL.rouge;
      if (key === 'noir') fill = CELL.noir;
      g.rect(r.x, r.y, r.w, r.h).fill(fill).stroke({ width: 2, color: '#e8d9a8' });
      if (isNum(key)) labels.push({ key, text: key.slice(1), size: 22 });
      else if (key.startsWith('c')) labels.push({ key, text: '2:1', size: 15, sub: payoutLabel(info.payout) });
      else if (key.startsWith('s')) labels.push({ key, text: info.short, size: 14, sub: payoutLabel(info.payout) });
      else if (key.startsWith('d')) labels.push({ key, text: info.short.replace('D', '') + (key === 'd1' ? 're' : 'e') + ' 12', size: 18, sub: payoutLabel(info.payout) });
      else labels.push({ key, text: info.short.toUpperCase(), size: key === 'manque' || key === 'passe' ? 17 : 15, sub: payoutLabel(info.payout) });
    }
    this.root.addChild(g);
    for (const l of labels) {
      const r = RECTS[l.key];
      const t = txt(l.text, { fontFamily: TITLE_FONT, fontSize: l.size });
      t.position.set(r.x + r.w / 2, r.y + r.h / 2 - (l.sub ? 8 : 0));
      if (l.key === 'n0') t.rotation = -Math.PI / 2;
      this.root.addChild(t);
      if (l.sub) {
        const s = txt(l.sub, { fontSize: 12, fill: '#ffe17a', fontWeight: '800' });
        s.position.set(r.x + r.w / 2, r.y + r.h / 2 + 13);
        this.root.addChild(s);
      }
    }
    const z = txt('CHIPS = GORGÉES · PLEIN = CUL SEC + PATRON 👑', { fontSize: 14, fill: '#9fb8a8', fontWeight: '600' });
    z.position.set(X0 + (CW * 14) / 2, Y0 + 3 * CH + 175);
    this.root.addChild(z);
  }

  private renderChips(g: any) {
    gsap.killTweensOf(this.chips.children.map((c) => c.scale));
    this.chips.removeChildren().forEach((c) => c.destroy({ children: true }));
    const stack: Record<string, number> = {};
    const seen = new Set<string>();
    for (const b of g.bets) {
      const r = RECTS[b.key];
      const p = this.ctx.player(b.pid);
      if (!r || !p) continue;
      const k = (stack[b.key] = (stack[b.key] ?? -1) + 1);
      const chip = new Container();
      const c = new Graphics();
      c.circle(2, 3, 17).fill({ color: '#000', alpha: 0.45 });
      c.circle(0, 0, 17).fill(p.color).stroke({ width: 3, color: '#ffffff' });
      c.circle(0, 0, 11).stroke({ width: 2, color: '#ffffff', alpha: 0.7 });
      chip.addChild(c);
      const t = txt(String(b.amount), { fontFamily: TITLE_FONT, fontSize: 15, fill: '#111' });
      chip.addChild(t);
      chip.position.set(r.x + r.w / 2 + ((k % 3) - 1) * 9, r.y + r.h / 2 - Math.floor(k / 3) * 7 - (k % 3) * 2);
      if (b.prison) {
        chip.alpha = 0.55;
        const lock = txt('🔒', { fontSize: 14 });
        lock.position.set(12, -12);
        chip.addChild(lock);
      }
      const id = `${b.pid}:${b.key}:${b.amount}:${b.prison ? 1 : 0}`;
      seen.add(id);
      if (!this.chipKeys.has(id)) {
        gsap.from(chip.scale, { x: 0, y: 0, duration: 0.45, ease: 'back.out(3)' });
        sfx.chip();
      }
      (chip as any).betKey = b.key;
      if (g.phase === 'result' && !BETS[b.key].numbers.includes(g.result)) chip.alpha = 0.25;
      this.chips.addChild(chip);
    }
    this.chipKeys = seen;
  }

  // ------------------------------------------------------------ état
  update(s: any) {
    const g = s.game;
    const newPhase = g.phase !== this.phase;
    this.phase = g.phase;
    this.renderChips(g);

    if (g.phase === 'spin' && this.spinKey !== `spin${g.spin}`) this.startSpin(g);
    if (g.phase === 'bet' && newPhase) {
      this.badge.visible = false;
      this.tapisGlow.clear();
      this.pocketGlow.clear();
      if (this.mode !== 'rest') this.mode = 'idle';
    }
    if (g.phase === 'result' && this.resultShown !== `res${g.spin}`) {
      this.resultShown = `res${g.spin}`;
      this.target = WHEEL_ORDER.indexOf(g.result);
      if (this.mode !== 'rest') {
        if (this.mode !== 'spin') this.w0 = this.wheelAngle, this.W = 0;
        this.finishSpin();
      }
      this.showResult(g);
    }
    this.renderHud(s);
  }

  private startSpin(g: any) {
    this.spinKey = `spin${g.spin}`;
    this.target = WHEEL_ORDER.indexOf(g.result);
    this.spinMs = g.spinMs;
    this.spinStart = performance.now() - (g.spinElapsed ?? 0);
    this.w0 = this.wheelAngle;
    this.W = Math.PI * 2 * 2.4;
    const aT = pocketAngle(this.target);
    const relNow = this.ballWorld - this.w0;
    const twoPi = Math.PI * 2;
    this.R = twoPi * 7 + ((((relNow - aT) % twoPi) + twoPi) % twoPi);
    this.mode = 'spin';
    this.beats.clear();
    this.badge.visible = false;
    this.tapisGlow.clear();
    this.pocketGlow.clear();
    sfx.whoosh();
  }

  private finishSpin() {
    this.mode = 'rest';
    this.restAt = performance.now();
    this.wheelAngle = this.w0 + this.W;
    const a = pocketAngle(this.target);
    this.pocketGlow.clear();
    this.pocketGlow
      .moveTo(Math.cos(a - SLOT / 2) * R_POCKET_IN, Math.sin(a - SLOT / 2) * R_POCKET_IN)
      .arc(0, 0, R_POCKET_OUT, a - SLOT / 2, a + SLOT / 2)
      .arc(0, 0, R_POCKET_IN, a + SLOT / 2, a - SLOT / 2, true)
      .closePath()
      .fill({ color: '#ffffff', alpha: 0.45 });
    sfx.thunk();
  }

  private showResult(g: any) {
    const n = g.result;
    this.badge.removeChildren().forEach((c) => c.destroy());
    const c = new Graphics().circle(0, 0, 92).fill(CELL[g.color]).stroke({ width: 8, color: '#ffe17a' });
    const t = txt(String(n), { fontFamily: TITLE_FONT, fontSize: 92 });
    this.badge.addChild(c, t);
    this.badge.visible = true;
    gsap.fromTo(this.badge.scale, { x: 0, y: 0 }, { x: 1, y: 1, duration: 0.6, ease: 'back.out(2.5)' });
    // cases gagnantes du tapis
    this.tapisGlow.clear();
    for (const [key, info] of Object.entries(BETS)) {
      if (!info.numbers.includes(n) || !RECTS[key]) continue;
      const r = RECTS[key];
      this.tapisGlow.rect(r.x, r.y, r.w, r.h).fill({ color: '#ffe17a', alpha: 0.5 });
    }
    // effets
    let anyWin = false;
    let plein = false;
    for (const chip of this.chips.children as any[]) {
      const win = BETS[chip.betKey]?.numbers.includes(n);
      if (win) {
        anyWin = true;
        if (isNum(chip.betKey)) plein = true;
        this.fx.burst(chip.x, chip.y, { count: 25, speed: [150, 450], life: [0.8, 1.4] });
        gsap.to(chip.scale, { x: 1.4, y: 1.4, duration: 0.3, yoyo: true, repeat: 5 });
      }
    }
    if (plein) {
      sfx.bigWin();
      this.fx.burst(CX, CY, { count: 220, speed: [400, 1300], life: [1.5, 3] });
    } else if (anyWin) sfx.win();
    else sfx.lose();
  }

  private renderHud(s: any) {
    const g = s.game;
    const status =
      g.phase === 'bet' ? 'Faites vos jeux !' : g.phase === 'spin' ? 'Rien ne va plus…' : `${g.result} ${g.color.toUpperCase()}${g.result === 0 ? (g.fixed ? ' — chances simples perdues' : ' — LA PRISON !') : ''}`;
    const byPlayer = new Map<string, any[]>();
    for (const b of g.bets) byPlayer.set(b.pid, [...(byPlayer.get(b.pid) ?? []), b]);
    const rows = s.players
      .filter((p: any) => p.connected || byPlayer.has(p.id))
      .map((p: any) => {
        const bets = byPlayer.get(p.id) ?? [];
        const chips = bets.map((b: any) => `<span class="chip" style="background:${p.color}">${b.prison ? '🔒' : ''}${b.amount} · ${esc(BETS[b.key].short)}</span>`).join('');
        let right = g.locked.includes(p.id) ? '<span class="lockdot">✔ prêt</span>' : g.phase === 'bet' ? '<span class="lockdot" style="color:#9fb8a8">réfléchit…</span>' : '';
        const o = g.outcomes?.[p.id];
        if (o) {
          const parts = [];
          if (o.give) parts.push(`<span class="outcome w">donne ${o.give}</span>`);
          if (o.culsec) parts.push(`<span class="outcome w">🥃 CUL SEC à imposer</span>`);
          if (o.drink) parts.push(`<span class="outcome l">boit ${o.drink}</span>`);
          if (!parts.length && o.details.some((d: any) => d.status === 'lose')) parts.push(`<span class="outcome l">perdu</span>`);
          if (o.details.some((d: any) => d.status === 'prison')) parts.push(`<span class="outcome">🔒 en prison</span>`);
          if (o.details.some((d: any) => d.status === 'refund')) parts.push(`<span class="outcome">libéré</span>`);
          right = `<span style="margin-left:auto;display:flex;gap:10px">${parts.join('')}</span>`;
        }
        return `<div class="row">${this.playerTag(p.id)} ${chips || '<span style="color:#9fb8a8">—</span>'} ${right}</div>`;
      })
      .join('');
    const hist = g.history.map((n: number) => `<div class="n ${numberColor(n)}">${n}</div>`).join('');
    this.hud.innerHTML = `
      <div class="hud-box" style="left:850px;top:30px;width:728px;height:110px;text-align:center">
        <div class="hud-sub">TOUR ${g.spin} / ${g.rounds}</div>
        <div class="hud-title" style="font-size:44px;${g.phase === 'result' ? 'color:#fff' : ''}">${status}</div>
      </div>
      <div class="hud-box chips-list" style="left:850px;top:560px;width:728px;height:320px;overflow:hidden">${rows}</div>
      <div class="history" style="position:absolute;left:30px;top:24px">${hist}</div>`;
  }

  tick(dt: number) {
    this.fx.update(dt);
    this.glowT += dt;
    this.tapisGlow.alpha = 0.5 + Math.sin(this.glowT * 6) * 0.35;
    this.pocketGlow.alpha = 0.6 + Math.sin(this.glowT * 6) * 0.4;

    if (this.mode === 'spin') {
      const u = clamp01((performance.now() - this.spinStart) / this.spinMs);
      this.wheelAngle = this.w0 + this.W * ease.outCubic(u);
      const aT = pocketAngle(this.target);
      let rel = aT + this.R * (1 - ease.outQuart(u));
      if (u > 0.55 && u < 0.92) rel += Math.sin(u * 80) * 0.06 * (1 - (u - 0.55) / 0.37);
      let r: number;
      if (u < 0.5) r = R_TRACK;
      else if (u < 0.78) {
        const k = (u - 0.5) / 0.28;
        r = lerp(R_TRACK, R_REST, ease.smooth(k)) + Math.abs(Math.sin(k * Math.PI * 4)) * 30 * (1 - k);
      } else {
        const k = (u - 0.78) / 0.22;
        r = R_REST + Math.abs(Math.sin(k * Math.PI * 3)) * 9 * (1 - k);
      }
      this.ballWorld = this.wheelAngle + rel;
      this.ballR = r;
      const pocket = Math.floor((rel + Math.PI / 2) / SLOT);
      if (pocket !== this.lastPocket && u > 0.42) sfx.tick(0.12 + (1 - u) * 0.2);
      this.lastPocket = pocket;
      for (const b of [0.7, 0.8, 0.88]) {
        if (u > b && !this.beats.has(b)) {
          this.beats.add(b);
          sfx.heartbeat();
        }
      }
      if (u >= 1) this.finishSpin();
    } else {
      this.wheelAngle += dt * 0.25;
      if (this.mode === 'rest') {
        this.ballWorld = this.wheelAngle + pocketAngle(this.target);
        this.ballR = R_REST;
      } else {
        this.ballR = R_TRACK;
      }
    }
    this.wheel.rotation = this.wheelAngle;
    this.ball.position.set(CX + Math.cos(this.ballWorld) * this.ballR, CY + Math.sin(this.ballWorld) * this.ballR);
    // zoom : quand la bille ralentit et va tomber, on se rapproche ; on reste ~4 s sur le résultat
    const u = this.mode === 'spin' ? clamp01((performance.now() - this.spinStart) / this.spinMs) : 0;
    const want = (this.mode === 'spin' && u > 0.7) || (this.mode === 'rest' && performance.now() - this.restAt < 4500) ? 1 : 0;
    this.zoomZ += (want - this.zoomZ) * Math.min(1, dt * (want ? 1.6 : 2.2));
    this.applyZoom();
  }

  /** 2D : on agrandit la zone de la roue autour de la bille (la 3D rapproche sa caméra à la place). */
  protected applyZoom() {
    const z = ease.smooth(clamp01(this.zoomZ));
    const fx = this.ball.x;
    const fy = this.ball.y;
    this.zone.pivot.set(fx, fy);
    this.zone.position.set(lerp(fx, CX, z), lerp(fy, CY, z));
    this.zone.scale.set(1 + 1.4 * z);
  }

  destroy() {
    gsap.killTweensOf(this.badge.scale);
    gsap.killTweensOf(this.chips.children.map((c) => c.scale));
    super.destroy();
  }
}
