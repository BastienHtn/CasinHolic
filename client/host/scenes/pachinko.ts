import { Container, Graphics, Text } from 'pixi.js';
import gsap from 'gsap';
import { PACHI, PINS, SLOTS, TULIPS, slotWidth, slotX } from '../../../shared/pachinko.ts';
import { sfx } from '../sfx.ts';
import { Scene, TITLE_FONT, avatarHtml, esc, txt, type Ctx } from './base.ts';

/** Position du plateau (600×840) sur l'écran virtuel 1600×900. */
export const BOARD_X = 500;
export const BOARD_Y = 30;

export interface BallKin { x: number; y: number; visible: boolean }
interface ShotView { path: number[]; at: number; landAt: number; points: number; end: { kind: string; index?: number }; power: number }

/**
 * Pachinko en 2D. Le serveur envoie la trajectoire de chaque bille (échantillonnée à 30 i/s) :
 * on la rejoue en suivant l'horloge du tour. `balls` est relu par la version 3D.
 */
export class PachinkoScene extends Scene {
  board = new Container();
  ballLayer = new Container();
  ballG: Graphics[] = [];
  tulipG: Graphics[] = [];
  slotG: Graphics[] = [];
  popups = new Container();
  balls: BallKin[] = Array.from({ length: PACHI.balls }, () => ({ x: 0, y: 0, visible: false }));
  tulipFlash = TULIPS.map(() => 0);
  slotFlash = SLOTS.map(() => 0);
  shots: ShotView[] = [];
  turnT0 = 0;
  turnKey = '';
  landed = new Set<number>();
  started = false;
  controlPower = 0.5;
  activeId: string | null = null;
  lastState: any = null;
  resultKey = '';
  t = 0;
  tickT = 0;

  constructor(ctx: Ctx, hud: HTMLDivElement) {
    super(ctx, hud);
    this.board.position.set(BOARD_X, BOARD_Y);
    this.ballLayer.position.set(BOARD_X, BOARD_Y);
    this.popups.position.set(BOARD_X, BOARD_Y);
    this.drawBoard();
    for (let i = 0; i < PACHI.balls; i++) {
      const b = new Graphics();
      b.circle(0, 0, PACHI.ball).fill('#cfd6dc');
      b.circle(-2, -2.5, 3).fill('#ffffff');
      b.circle(0, 0, PACHI.ball).stroke({ width: 1.5, color: '#6f7b84' });
      b.visible = false;
      this.ballG.push(b);
      this.ballLayer.addChild(b);
    }
    this.root.addChild(this.board, this.ballLayer, this.popups, this.fx);
  }

  // ------------------------------------------------------------ dessin du plateau
  protected drawBoard() {
    const g = new Graphics();
    const { W, H, cx, cy, R, left, right, laneX, laneTop, floor } = PACHI;
    // caisse
    g.roundRect(-34, -22, W + 68, H + 44, 40).fill('#6a0f22');
    g.roundRect(-24, -12, W + 48, H + 24, 34).stroke({ width: 6, color: '#e8c56a' });
    // fond du plateau (arc + rectangle)
    const shape = () => {
      g.moveTo(left, cy);
      g.arc(cx, cy, R, Math.PI, 0);
      g.lineTo(right, H - 20);
      g.lineTo(left, H - 20);
      g.closePath();
    };
    shape();
    g.fill('#241040');
    for (let k = 0; k < 6; k++) {
      g.circle(cx, 470, 260 - k * 40).fill({ color: '#7b2cbf', alpha: 0.07 });
    }
    shape();
    g.stroke({ width: 5, color: '#e8c56a' });
    // étoiles du décor
    for (let i = 0; i < 40; i++) {
      const x = left + 20 + ((i * 137) % (laneX - left - 40));
      const y = 80 + ((i * 89) % 640);
      g.star(x, y, 4, 4, 1.6).fill({ color: '#ffe17a', alpha: 0.18 });
    }
    // couloir de lancement
    g.rect(laneX - 2, laneTop, 5, floor - laneTop + 20).fill('#e8c56a');
    g.roundRect(laneX + 8, floor - 40, right - laneX - 16, 54, 6).fill('#3a2a2a');
    g.circle((laneX + right) / 2, floor + 2, 9).fill('#e0354f');
    // clous
    for (const [x, y] of PINS) {
      g.circle(x + 1, y + 1.5, PACHI.pin).fill({ color: '#000', alpha: 0.4 });
      g.circle(x, y, PACHI.pin).fill('#f2d27a');
    }
    // cases du bas
    const sw = slotWidth();
    SLOTS.forEach((v, i) => {
      const sg = new Graphics();
      const x0 = left + sw * i + 3;
      sg.roundRect(x0, floor - 2, sw - 6, 34, 6).fill(v ? '#1f6b4a' : '#0c0c0c');
      this.slotG.push(sg);
      this.board.addChild(sg);
    });
    this.board.addChildAt(g, 0);
    SLOTS.forEach((v, i) => {
      const t = txt(v ? String(v) : '✕', { fontFamily: TITLE_FONT, fontSize: v ? 24 : 18, fill: v ? '#ffe17a' : '#555' });
      t.position.set(slotX(i), floor + 15);
      this.board.addChild(t);
    });
    // tulipes
    TULIPS.forEach((tl, i) => {
      const tg = new Graphics();
      const big = i === 0;
      const w = big ? 26 : 22;
      tg.moveTo(-w, -8).quadraticCurveTo(-w - 4, 18, 0, 22).quadraticCurveTo(w + 4, 18, w, -8).lineTo(w * 0.45, 4).lineTo(0, -10).lineTo(-w * 0.45, 4).closePath().fill(big ? '#ff4d8d' : '#ff8fb8');
      tg.rect(-3, 22, 6, 18).fill('#3ddc97');
      tg.position.set(tl.x, tl.y);
      this.tulipG.push(tg);
      this.board.addChild(tg);
      const lbl = txt(tl.label, { fontFamily: TITLE_FONT, fontSize: big ? 22 : 18, fill: '#ffe17a', stroke: { color: '#000', width: 4 } });
      lbl.position.set(tl.x, tl.y - 44);
      this.board.addChild(lbl);
    });
  }

  // ------------------------------------------------------------ état serveur
  onLive(d: any) {
    if (d.game === 'pachinko' && typeof d.power === 'number') this.controlPower = d.power;
  }

  update(s: any) {
    const g = s.game;
    this.lastState = s;
    const key = `${g.round}-${g.activeId}`;
    if (key !== this.turnKey) {
      this.turnKey = key;
      this.landed.clear();
      this.controlPower = g.power ?? 0.5;
      if (g.phase === 'turn' && g.activeId) sfx.beep(true);
    }
    this.activeId = g.activeId;
    this.started = g.started;
    this.shots = g.shots ?? [];
    if (g.elapsed != null) this.turnT0 = performance.now() - g.elapsed;
    if (g.phase === 'result' && this.resultKey !== `r${g.round}`) {
      this.resultKey = `r${g.round}`;
      sfx.fanfare();
      this.fx.burst(800, 300, { count: 160, speed: [300, 1000] });
    }
    this.renderHud(s);
  }

  /** Score d'un joueur affiché : tours finis + billes déjà arrivées du tour en cours. */
  protected liveScore(id: string) {
    const g = this.lastState?.game;
    if (!g) return 0;
    if (id in (g.scores ?? {})) return g.scores[id];
    if (id !== this.activeId || !this.started) return null;
    const now = performance.now() - this.turnT0;
    return this.shots.filter((s) => s.landAt <= now).reduce((a, s) => a + s.points, 0);
  }

  protected renderHud(s: any) {
    const g = s.game;
    const rows = g.order
      .map((id: string) => {
        const p = this.ctx.player(id);
        if (!p) return '';
        const active = id === g.activeId;
        const done = id in g.scores;
        const sc = this.liveScore(id);
        return `<div class="pa-row ${active ? 'on' : ''}" style="--c:${p.color}">${avatarHtml(p.avatar, p.color, 34)}<span class="nm">${esc(p.name)}</span>
          <b id="pa-sc-${id}">${sc ?? (done ? 0 : '—')}</b><span class="st">${active ? '▶' : done ? '✓' : ''}</span></div>`;
      })
      .join('');
    const a = g.activeId ? this.ctx.player(g.activeId) : null;
    const powers = this.shots.map((x) => `<i style="bottom:${Math.round(x.power * 100)}%"></i>`).join('');
    const right =
      g.phase === 'turn' && a
        ? `<div class="hud-box pa-side" style="left:1150px;top:24px;width:430px;height:852px">
        <div style="text-align:center">${avatarHtml(a.avatar, a.color, 110)}<div class="hud-title" style="color:${a.color};margin-top:8px">${esc(a.name)}</div>
        <div style="color:#9fb8a8">${g.started ? 'lance ses billes !' : 'touche ta molette sur le téléphone…'}</div></div>
        <div class="pa-mid"><div class="pa-gauge"><div class="ctl" id="pa-ctl"></div>${powers}<span class="lo">doux</span><span class="hi">fort</span></div>
        <div><div style="color:#9fb8a8">Billes</div><div class="pa-left" id="pa-left"></div><div style="color:#9fb8a8;margin-top:16px">Score</div><div class="pa-big" id="pa-turn">0</div></div></div></div>`
        : '';
    let podium = '';
    if (g.phase === 'result' && g.results) {
      const ids = Object.keys(g.results).sort((x, y) => g.results[x].rank - g.results[y].rank);
      podium = `<div class="hud-box pa-podium"><div class="hud-title">🏆 Podium de la manche ${g.round}</div>
        ${ids
          .map((id) => {
            const r = g.results[id];
            return `<div class="pa-prow">${['🥇', '🥈', '🥉'][r.rank] ?? `<span class="rk">${r.rank + 1}</span>`} ${this.playerTag(id)} <b>${r.score} pts</b> ${r.give ? `<b class="outcome w">donne ${r.give}</b>` : ''}</div>`;
          })
          .join('')}</div>`;
    }
    this.hud.innerHTML = `
      <div class="hud-box" style="left:20px;top:24px;width:450px;height:852px;display:flex;flex-direction:column;gap:10px">
        <div class="hud-title">MANCHE ${g.round} / ${g.rounds}</div><div style="color:#9fb8a8;margin-top:-6px">10 billes chacun · le meilleur distribue 3 gorgées</div>
        <div class="pa-list">${rows}</div></div>
      ${right}${podium}
      ${g.phase === 'turn' && !g.started && a ? `<div class="hud-box pa-call" style="left:${BOARD_X + 70}px;top:${BOARD_Y + 330}px;width:460px">👆 <b style="color:${a.color}">${esc(a.name)}</b>, touche ta molette !</div>` : ''}`;
    this.updateLiveHud();
  }

  private updateLiveHud() {
    const ctl = document.getElementById('pa-ctl');
    if (ctl) ctl.style.bottom = `${Math.round(this.controlPower * 100)}%`;
    const left = document.getElementById('pa-left');
    const now = performance.now() - this.turnT0;
    const fired = this.started ? this.shots.filter((s) => s.at <= now).length : 0;
    if (left) {
      const html = Array.from({ length: PACHI.balls }, (_, i) => `<i class="${i < PACHI.balls - fired ? 'on' : ''}"></i>`).join('');
      if (left.innerHTML !== html) left.innerHTML = html;
    }
    if (this.activeId) {
      const sc = this.liveScore(this.activeId);
      const el = document.getElementById('pa-turn');
      if (el && sc != null) el.textContent = String(sc);
      const row = document.getElementById(`pa-sc-${this.activeId}`);
      if (row && sc != null) row.textContent = String(sc);
    }
  }

  // ------------------------------------------------------------ frame
  tick(dt: number) {
    this.t += dt;
    this.fx.update(dt);
    const now = performance.now() - this.turnT0;
    let inFlight = 0;
    this.balls.forEach((b) => (b.visible = false));
    if (this.started) {
      this.shots.forEach((s, i) => {
        if (i >= this.balls.length) return;
        const local = now - s.at;
        const n = s.path.length / 2;
        if (local < 0) return;
        const f = (local / 1000) * PACHI.fps;
        if (f >= n - 1) {
          if (!this.landed.has(i)) {
            this.landed.add(i);
            this.onLand(s);
          }
          return;
        }
        const k = Math.floor(f);
        const u = f - k;
        const b = this.balls[i];
        b.x = s.path[k * 2] + (s.path[k * 2 + 2] - s.path[k * 2]) * u;
        b.y = s.path[k * 2 + 1] + (s.path[k * 2 + 3] - s.path[k * 2 + 1]) * u;
        b.visible = true;
        if (b.y > 120 && b.x < PACHI.laneX) inFlight++;
      });
    }
    // cliquetis des billes sur les clous
    this.tickT -= dt;
    if (inFlight && this.tickT <= 0) {
      this.tickT = 0.06 + Math.random() * 0.12 / inFlight;
      sfx.tick(0.04 + Math.random() * 0.05);
    }
    this.tulipFlash = this.tulipFlash.map((v) => Math.max(0, v - dt));
    this.slotFlash = this.slotFlash.map((v) => Math.max(0, v - dt));
    this.updateLiveHud();
    this.draw2D();
  }

  private onLand(s: ShotView) {
    const end = s.end;
    let x = 0;
    let y = 0;
    if (end.kind === 'tulip') {
      const tl = TULIPS[end.index!];
      x = tl.x;
      y = tl.y;
      this.tulipFlash[end.index!] = 1.6;
      if (end.index === 0) {
        sfx.bigWin();
        this.fx.burst(BOARD_X + x, BOARD_Y + y, { count: 140, speed: [200, 900] });
      } else {
        sfx.win();
        this.fx.burst(BOARD_X + x, BOARD_Y + y, { count: 50, speed: [150, 500] });
      }
    } else if (end.kind === 'slot') {
      x = slotX(end.index!);
      y = PACHI.floor;
      this.slotFlash[end.index!] = 1;
      s.points ? sfx.coin() : sfx.thunk();
    } else {
      x = (PACHI.laneX + PACHI.right) / 2;
      y = PACHI.floor - 30;
      sfx.thunk();
    }
    const label = s.points ? `+${s.points}` : end.kind === 'miss' ? 'raté' : '0';
    const t: Text = txt(label, { fontFamily: TITLE_FONT, fontSize: s.points >= 10 ? 54 : 34, fill: s.points ? '#ffe17a' : '#bbbbbb', stroke: { color: '#000', width: 6 } });
    t.position.set(x, y - 20);
    this.popups.addChild(t);
    gsap.to(t, { y: y - 90, alpha: 0, duration: 1.4, ease: 'power2.out', onComplete: () => t.destroy() });
    this.renderHudSoon();
  }

  private hudTimer: any = null;
  private renderHudSoon() {
    if (this.hudTimer || !this.lastState) return;
    this.hudTimer = setTimeout(() => {
      this.hudTimer = null;
      if (this.lastState) this.renderHud(this.lastState);
    }, 50);
  }

  /** Rendu Pixi des billes et des clignotements (surchargé par la 3D). */
  protected draw2D() {
    this.balls.forEach((b, i) => {
      const g = this.ballG[i];
      g.visible = b.visible;
      g.position.set(b.x, b.y);
    });
    this.tulipG.forEach((g, i) => {
      const f = this.tulipFlash[i];
      g.scale.set(1 + Math.sin(f * 14) * 0.12 * Math.min(1, f));
      g.tint = f > 0 && Math.floor(f * 8) % 2 ? 0xffff88 : 0xffffff;
    });
    this.slotG.forEach((g, i) => (g.tint = this.slotFlash[i] > 0 && Math.floor(this.slotFlash[i] * 10) % 2 ? 0xffe17a : 0xffffff));
  }

  destroy() {
    if (this.hudTimer) clearTimeout(this.hudTimer);
    gsap.killTweensOf(this.popups.children);
    super.destroy();
  }
}
