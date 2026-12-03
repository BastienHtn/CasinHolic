import { Container, Graphics, Text } from 'pixi.js';
import gsap from 'gsap';
import { LIMITS } from '../../../shared/game-data.ts';
import { sfx } from '../sfx.ts';
import { sx } from '../../shared/soft.ts';
import { Scene, TITLE_FONT, esc, txt, type Ctx } from './base.ts';

const BX = 800;
const BY = 610;
const S = 0.85;
const NECK_TOP = BY - 345 * S;
const GX0 = 120;
const GX1 = 1480;
const GY0 = 840;
const GY1 = 260;

export class BouchonScene extends Scene {
  bottle = new Container();
  cork = new Container();
  graph = new Graphics();
  multText: Text;
  sub: Text;
  flash = new Graphics();
  floaters = new Container();
  roundKey = '';
  risingKey = '';
  crashKey = '';
  readyKey = '';
  risingStart = 0;
  k = 0.14;
  m = 1;
  phase = '';
  t = 0;
  fizz: { set: (m: number) => void; stop: () => void } | null = null;
  seenCashed = new Set<string>();
  curve: [number, number][] = [];
  lastCount = -1;
  endsAtLocal = 0;

  constructor(ctx: Ctx, hud: HTMLDivElement) {
    super(ctx, hud);
    this.root.addChild(this.graph);
    this.drawBottle();
    this.multText = txt('×1.00', { fontFamily: TITLE_FONT, fontSize: 130, stroke: { color: '#000', width: 10 } });
    this.multText.position.set(BX, 140);
    this.sub = txt('', { fontFamily: TITLE_FONT, fontSize: 34, fill: '#ffcf4d', stroke: { color: '#000', width: 6 } });
    this.sub.position.set(BX, 235);
    this.flash.rect(0, 0, 1600, 900).fill('#ffffff');
    this.flash.alpha = 0;
    this.root.addChild(this.fx, this.floaters, this.multText, this.sub, this.flash);
  }

  protected drawBottle() {
    const g = new Graphics();
    g.ellipse(0, 268, 140, 22).fill({ color: '#000', alpha: 0.4 });
    g.moveTo(-110, 20).bezierCurveTo(-110, -110, -36, -120, -36, -200).lineTo(36, -200).bezierCurveTo(36, -120, 110, -110, 110, 20).closePath().fill('#14532d');
    g.roundRect(-110, -20, 220, 285, 46).fill('#14532d');
    g.rect(-36, -330, 72, 140).fill('#14532d');
    g.roundRect(-84, -150, 22, 380, 11).fill({ color: '#ffffff', alpha: 0.12 });
    g.rect(-40, -345, 80, 110).fill('#d4a640');
    g.rect(-40, -260, 80, 10).fill('#b8860b');
    g.roundRect(-92, 50, 184, 130, 14).fill('#f3e9c6').stroke({ width: 4, color: '#d4a640' });
    this.bottle.addChild(g);
    const l1 = txt('CASINHOLIC', { fontFamily: 'Limelight, Righteous, serif', fontSize: 27, fill: '#7a0018' });
    l1.position.set(0, 98);
    const l2 = txt('BRUT · CUVÉE PRESSION', { fontSize: 13, fill: '#5a3a00', fontWeight: '800' });
    l2.position.set(0, 145);
    this.bottle.addChild(l1, l2);
    const c = new Graphics();
    c.roundRect(-30, -55, 60, 62, 10).fill('#c8955a').stroke({ width: 3, color: '#8a5a2a' });
    c.ellipse(0, -55, 30, 10).fill('#d9a86c');
    c.moveTo(-34, -10).lineTo(0, -60).lineTo(34, -10).stroke({ width: 3, color: '#ddd' });
    this.cork.addChild(c);
    this.cork.position.set(0, -345);
    this.bottle.addChild(this.cork);
    this.bottle.position.set(BX, BY);
    this.bottle.scale.set(S);
    this.root.addChild(this.bottle);
  }

  update(s: any) {
    const g = s.game;
    this.k = g.k;
    this.phase = g.phase;
    this.endsAtLocal = s.endsAt ? performance.now() + (s.endsAt - s.now) : 0;
    if (g.phase === 'bet' && this.roundKey !== `b${g.round}`) this.resetRound(g);
    if (g.phase === 'ready' && this.readyKey !== `r${g.round}`) {
      this.readyKey = `r${g.round}`;
      this.sub.text = 'POSEZ VOS POUCES !';
      this.multText.text = '×1.00';
      sfx.beep();
    }
    if (g.phase === 'rising' && this.risingKey !== `x${g.round}`) {
      this.risingKey = `x${g.round}`;
      this.risingStart = performance.now() - (g.risingElapsed ?? 0);
      this.curve = [];
      this.sub.text = 'LÂCHE POUR ENCAISSER !';
      this.fizz?.stop();
      this.fizz = sfx.fizz();
    }
    if (g.phase === 'rising' || g.phase === 'crashed') {
      for (const [id, m] of Object.entries(g.cashed as Record<string, number>)) {
        if (this.seenCashed.has(id)) continue;
        this.seenCashed.add(id);
        this.floatCash(id, m);
      }
    }
    if (g.phase === 'crashed' && this.crashKey !== `c${g.round}`) this.boom(g);
    this.renderHud(s);
  }

  private resetRound(g: any) {
    this.roundKey = `b${g.round}`;
    gsap.killTweensOf(this.cork);
    gsap.killTweensOf(this.cork.position);
    this.cork.position.set(0, -345);
    this.cork.rotation = 0;
    this.cork.alpha = 1;
    this.bottle.position.set(BX, BY);
    this.bottle.rotation = 0;
    this.m = 1;
    this.curve = [];
    this.graph.clear();
    this.multText.text = '×1.00';
    this.multText.style.fill = '#fdf6e3';
    this.multText.scale.set(1);
    this.sub.text = sx(`MISEZ 1 À ${LIMITS.bouchonBet} GORGÉES`);
    this.seenCashed.clear();
    this.floaters.removeChildren().forEach((c) => c.destroy());
  }

  private floatCash(id: string, m: number) {
    const p = this.ctx.player(id);
    if (!p) return;
    sfx.coin();
    const t = txt(`${p.name} ×${m.toFixed(2)}`, { fontFamily: TITLE_FONT, fontSize: 30, fill: p.color, stroke: { color: '#000', width: 6 } });
    const x = 330 + Math.random() * 200 + (Math.random() < 0.5 ? 0 : 640);
    t.position.set(x, 560);
    this.floaters.addChild(t);
    gsap.to(t.position, { y: 330, duration: 2.2, ease: 'power2.out' });
    gsap.to(t, { alpha: 0.85, duration: 2.2 });
    this.fx.burst(x, 560, { count: 18, speed: [150, 400], life: [0.6, 1.2], colors: ['#ffcf4d', '#fff'] });
  }

  private boom(g: any) {
    this.crashKey = `c${g.round}`;
    this.fizz?.stop();
    this.fizz = null;
    this.m = g.crashAt;
    const allCashed = g.participants.length > 0 && g.participants.every((id: string) => id in g.cashed);
    this.multText.text = `POP ! ×${g.crashAt.toFixed(2)}`;
    this.multText.style.fill = '#ff2244';
    this.sub.text = allCashed ? 'Tout le monde a lâché à temps !' : g.participants.length ? 'LE BOUCHON A SAUTÉ !' : 'Personne n’a posé son pouce…';
    sfx.pop();
    gsap.fromTo(this.flash, { alpha: 0.8 }, { alpha: 0, duration: 0.7 });
    gsap.to(this.cork.position, { y: -1400, x: 260, duration: 1.1, ease: 'power2.out' });
    gsap.to(this.cork, { rotation: 9, duration: 1.1 });
    const neckX = this.bottle.x;
    this.fx.burst(neckX, NECK_TOP, { count: 260, colors: ['#ffffff', '#fff6d5', '#f5d76e', '#ffe9a8'], shape: 'circle', speed: [500, 1600], angle: [-Math.PI * 0.85, -Math.PI * 0.15], gravity: 1300, size: [6, 18], life: [1, 2.2] });
    this.fx.burst(neckX, NECK_TOP, { count: 80, speed: [400, 1100], angle: [-Math.PI, 0], life: [1.5, 2.6] });
    gsap.fromTo(this.multText.scale, { x: 1.6, y: 1.6 }, { x: 1, y: 1, duration: 0.6, ease: 'back.out(3)' });
    setTimeout(() => (Object.keys(g.cashed).length ? sfx.win() : sfx.lose()), 900);
  }

  private drawGraph() {
    const g = this.graph;
    g.clear();
    if (this.curve.length < 2) return;
    const tMax = Math.max(8, this.curve[this.curve.length - 1][0] * 1.15);
    const mMax = Math.max(3, this.m * 1.2);
    const px = (t: number) => GX0 + (t / tMax) * (GX1 - GX0);
    const py = (m: number) => GY0 - ((m - 1) / (mMax - 1)) * (GY0 - GY1);
    for (let m = 1; m <= mMax; m += mMax > 8 ? 2 : 1) {
      g.moveTo(GX0, py(m)).lineTo(GX1, py(m));
    }
    g.stroke({ width: 1, color: '#ffffff', alpha: 0.08 });
    g.moveTo(px(this.curve[0][0]), py(this.curve[0][1]));
    for (const [t, m] of this.curve) g.lineTo(px(t), py(m));
    g.stroke({ width: 14, color: '#ff3d7f', alpha: 0.18 });
    g.moveTo(px(this.curve[0][0]), py(this.curve[0][1]));
    for (const [t, m] of this.curve) g.lineTo(px(t), py(m));
    g.stroke({ width: 5, color: '#ff3d7f' });
  }

  private renderHud(s: any) {
    const g = s.game;
    const ids: string[] = g.phase === 'rising' || g.phase === 'crashed' ? (g.participants.length ? g.participants : Object.keys(g.bets)) : Object.keys(g.bets);
    const rows = ids
      .map((id) => {
        const mise = g.bets[id] ?? 1;
        let state = '';
        if (g.phase === 'bet') state = g.locked.includes(id) ? '<span class="lockdot">✔</span>' : '<span class="lockdot" style="color:#9fb8a8">…</span>';
        if (g.phase === 'ready') state = g.holding.includes(id) ? '<span class="lockdot">👍 en place</span>' : '<span class="lockdot" style="color:#ff7a85">pas de pouce !</span>';
        if (g.phase === 'rising') state = id in g.cashed ? `<span class="outcome w" style="margin-left:auto">💰 ×${g.cashed[id].toFixed(2)}</span>` : '<span class="lockdot" style="color:#ffcf4d">👍 tient bon…</span>';
        if (g.phase === 'crashed') {
          const o = g.outcome?.[id];
          state = o ? (o.give ? `<span class="outcome w" style="margin-left:auto">donne ${o.give}${o.bonus ? ' 💀😎' : ''}</span>` : `<span class="outcome l" style="margin-left:auto">💥 boit ${o.drink}</span>`) : '';
        }
        return `<div class="row">${this.playerTag(id)} <span class="chip" style="background:#ffcf4d">${mise}</span>${state}</div>`;
      })
      .join('');
    const hist = (g.history as number[]).map((m) => `<span class="bh-mult" style="background:${m < 2 ? '#ff7a85' : m < 4 ? '#ffcf4d' : '#2ee88a'}">×${m.toFixed(2)}</span>`).join('');
    const dd = g.daredevil && g.participants.length > 1 ? `<div style="margin-top:10px;font-size:18px">😎 Trompe-la-mort : ${this.playerTag(g.daredevil)} (+${LIMITS.daredevilBonus})</div>` : '';
    this.hud.innerHTML = `
      <div class="hud-box" style="left:24px;top:24px;width:330px">
        <div class="hud-sub">BOUTEILLE ${g.round} / ${g.rounds}</div>
        <div class="chips-list" style="margin-top:8px">${rows}</div>${dd}
      </div>
      <div class="hud-box" style="right:24px;top:24px;width:330px;font-size:16px;line-height:1.5">
        <b class="gold">Règles</b><br>Garde le pouce sur ton écran.<br>Lâche = tu distribues <b>mise × multiplicateur</b>.<br>Bouchon sauté avant = tu bois ta mise.<br>Le dernier à lâcher gagne +${LIMITS.daredevilBonus} 😎
        ${hist ? `<div class="bh-hist-t">Les bouteilles précédentes ont sauté à :</div><div class="bh-hist">${hist}</div>` : ''}
      </div>`;
  }

  tick(dt: number) {
    this.t += dt;
    this.fx.update(dt);
    if (this.phase === 'ready' && this.endsAtLocal) {
      const left = Math.ceil((this.endsAtLocal - performance.now()) / 1000);
      if (left !== this.lastCount && left >= 0) {
        this.lastCount = left;
        if (left > 0) {
          this.multText.text = String(left);
          sfx.beep(left === 1);
        }
      }
      this.bottle.x = BX + Math.sin(this.t * 30) * 2;
    }
    if (this.phase === 'rising') {
      const el = (performance.now() - this.risingStart) / 1000;
      this.m = Math.floor(Math.exp(this.k * el) * 100) / 100;
      this.curve.push([el, this.m]);
      this.drawGraph();
      this.multText.text = `×${this.m.toFixed(2)}`;
      this.multText.style.fill = this.m < 1.5 ? '#fdf6e3' : this.m < 2.5 ? '#ffe17a' : this.m < 4 ? '#ff9f1c' : '#ff2244';
      const pulse = 1 + Math.sin(this.t * (6 + this.m * 2)) * 0.03 * Math.min(4, this.m);
      this.multText.scale.set(pulse);
      const amp = Math.min(22, (this.m - 1) * 7);
      this.bottle.x = BX + Math.sin(this.t * 63) * amp;
      this.bottle.rotation = Math.sin(this.t * 41) * amp * 0.004;
      this.cork.y = -345 - Math.abs(Math.sin(this.t * 25)) * Math.min(14, (this.m - 1) * 3);
      this.fizz?.set(this.m);
      if (Math.random() < Math.min(1, 0.2 + this.m * 0.15)) {
        this.fx.burst(this.bottle.x, NECK_TOP + 20, { count: 1 + Math.floor(this.m / 2), colors: ['#ffffff', '#fff6d5'], shape: 'circle', speed: [40, 160], angle: [-Math.PI * 0.7, -Math.PI * 0.3], gravity: -150, size: [4, 9], life: [0.4, 0.9] });
      }
    } else if (this.phase === 'crashed') {
      this.bottle.x += (BX - this.bottle.x) * 0.1;
      this.bottle.rotation *= 0.9;
    }
  }

  destroy() {
    this.fizz?.stop();
    gsap.killTweensOf([this.cork, this.cork.position, this.flash, this.multText.scale]);
    this.floaters.children.forEach((c) => gsap.killTweensOf([c, c.position]));
    super.destroy();
  }
}

void esc;
