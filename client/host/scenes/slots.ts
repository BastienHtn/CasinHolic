import { Container, Graphics, Text } from 'pixi.js';
import gsap from 'gsap';
import { SYMBOLS, SYMBOL_IDS, type SymbolId } from '../../../shared/game-data.ts';
import { sfx } from '../sfx.ts';
import { EMOJI_FONT, Scene, TITLE_FONT, avatarHtml, txt, type Ctx } from './base.ts';
import { isSoft } from '../../shared/soft.ts';

const ROW = 130;
const MID_Y = 435;
const WIN_TOP = MID_Y - ROW * 1.5;
const WIN_BOT = MID_Y + ROW * 1.5;
const REEL_X = [600, 800, 1000];
const REEL_W = 180;

const randSym = (): SymbolId => {
  const total = SYMBOL_IDS.reduce((s, id) => s + SYMBOLS[id].weight, 0);
  let r = Math.random() * total;
  for (const id of SYMBOL_IDS) if ((r -= SYMBOLS[id].weight) < 0) return id;
  return 'cherry';
};

function symbolText(id: SymbolId) {
  const t =
    id === 'seven'
      ? new Text({ text: '7', style: { fontFamily: TITLE_FONT, fontSize: 112, fill: '#ff2244', stroke: { color: '#ffe17a', width: 7 } } })
      : new Text({ text: SYMBOLS[id].glyph, style: { fontFamily: EMOJI_FONT, fontSize: 92 } });
  t.anchor.set(0.5);
  return t;
}

class Reel {
  c = new Container();
  strip: SymbolId[] = [randSym(), randSym(), randSym()];
  texts: Text[] = [];
  offset = 0;
  lastIdx = 0;
  constructor(public x: number) {
    const mask = new Graphics().rect(x - REEL_W / 2, WIN_TOP, REEL_W, ROW * 3).fill('#fff');
    this.c.addChild(mask);
    this.c.mask = mask;
    this.build();
  }
  build() {
    this.texts.forEach((t) => t.destroy());
    this.texts = this.strip.map((id) => {
      const t = symbolText(id);
      this.c.addChild(t);
      return t;
    });
    this.layout();
  }
  layout() {
    const vel = 0;
    this.texts.forEach((t, k) => {
      const y = MID_Y + ROW - k * ROW + this.offset;
      t.visible = y > WIN_TOP - ROW && y < WIN_BOT + ROW;
      if (t.visible) t.position.set(this.x, y + vel);
    });
  }
  /** Prépare une nouvelle bande qui part des symboles visibles et finit sur le résultat. */
  prepare(result: SymbolId, len: number, above?: SymbolId) {
    const keep = this.strip.slice(-3);
    const mid = Array.from({ length: len }, randSym);
    this.strip = [...keep, ...mid, randSym(), result, above ?? randSym()];
    this.offset = 0;
    this.lastIdx = 0;
    this.build();
    return (this.strip.length - 3) * ROW;
  }
  middle() {
    return this.texts[this.texts.length - 2];
  }
}

export class SlotsScene extends Scene {
  reels: Reel[] = [];
  bulbs: Graphics[] = [];
  lever = new Container();
  payline = new Graphics();
  flash = new Graphics();
  coin = new Container();
  spinKey = '';
  resultKey = '';
  doubleKey = '';
  turnKey = '';
  teasing = false;
  teaseTimer = 0;
  t = 0;
  bulbSpeed = 2;
  tweens: gsap.core.Tween[] = [];

  constructor(ctx: Ctx, hud: HTMLDivElement) {
    super(ctx, hud);
    this.drawMachine();
    REEL_X.forEach((x) => {
      const r = new Reel(x);
      this.reels.push(r);
      this.root.addChild(r.c);
    });
    const shade = new Graphics();
    shade.rect(510, WIN_TOP, 580, 50).fill({ color: '#000', alpha: 0.35 });
    shade.rect(510, WIN_BOT - 50, 580, 50).fill({ color: '#000', alpha: 0.35 });
    this.root.addChild(shade);
    this.payline.rect(500, MID_Y - 3, 600, 6).fill('#ff3d7f');
    this.payline.alpha = 0.6;
    this.root.addChild(this.payline);
    this.drawLever();
    this.coin.position.set(800, MID_Y);
    this.coin.visible = false;
    this.flash.rect(0, 0, 1600, 900).fill('#ff0033');
    this.flash.alpha = 0;
    this.root.addChild(this.coin, this.fx, this.flash);
  }

  protected drawMachine() {
    const g = new Graphics();
    g.roundRect(470, 70, 660, 800, 50).fill({ color: '#000', alpha: 0.4 });
    g.roundRect(460, 55, 660, 800, 50).fill('#8b0d2a').stroke({ width: 10, color: '#ffcf4d' });
    g.roundRect(490, 80, 600, 120, 30).fill('#2a0410').stroke({ width: 4, color: '#ffcf4d' });
    g.roundRect(495, WIN_TOP - 15, 610, ROW * 3 + 30, 20).fill('#d9c9a0').stroke({ width: 6, color: '#ffcf4d' });
    REEL_X.forEach((x) => g.roundRect(x - REEL_W / 2, WIN_TOP, REEL_W, ROW * 3, 8).fill('#fffaf0'));
    g.roundRect(500, 670, 600, 160, 24).fill('#2a0410').stroke({ width: 3, color: '#ffcf4d' });
    this.root.addChild(g);
    const title = txt('CASINHOLIC', { fontFamily: 'Limelight, Righteous, serif', fontSize: 66, fill: '#f3d98d', stroke: { color: '#5a0714', width: 8 } });
    title.position.set(790, 140);
    this.root.addChild(title);
    // ampoules autour de la machine
    const pts: [number, number][] = [];
    for (let i = 0; i <= 12; i++) pts.push([480 + i * 50, 66]);
    for (let i = 1; i <= 15; i++) pts.push([1110, 66 + i * 50]);
    for (let i = 11; i >= 0; i--) pts.push([480 + i * 50, 846]);
    for (let i = 15; i >= 1; i--) pts.push([470, 66 + i * 50]);
    for (const [x, y] of pts) {
      const b = new Graphics().circle(0, 0, 8).fill('#fff3b0');
      b.position.set(x, y);
      this.bulbs.push(b);
      this.root.addChild(b);
    }
  }

  protected drawLever() {
    const base = new Graphics().roundRect(1120, 400, 60, 90, 14).fill('#5a5a5a').stroke({ width: 4, color: '#ffcf4d' });
    this.root.addChild(base);
    const stick = new Graphics().roundRect(-7, -200, 14, 200, 7).fill('#cfcfcf');
    const knob = new Graphics().circle(0, -205, 30).fill('#e63946').stroke({ width: 4, color: '#fff' });
    knob.circle(-9, -214, 9).fill({ color: '#fff', alpha: 0.6 });
    this.lever.addChild(stick, knob);
    this.lever.position.set(1165, 440);
    this.root.addChild(this.lever);
  }

  /** Pour le gros plan 3D : fin prévue du tirage et moment du résultat. */
  spinT0 = 0;
  spinEnd = 0;
  resultAt = 0;
  slotPhase = '';

  update(s: any) {
    const g = s.game;
    this.slotPhase = g.phase;
    if (g.phase === 'turn' && this.turnKey !== `t${g.turn}`) {
      this.turnKey = `t${g.turn}`;
      this.coin.visible = false;
      this.payline.alpha = 0.6;
      this.bulbSpeed = 2;
      sfx.beep();
    }
    if (g.phase === 'spin' && this.spinKey !== `s${g.turn}`) this.spin(g);
    if (['result', 'double', 'doubleResult'].includes(g.phase) && this.resultKey !== `r${g.turn}`) {
      this.resultKey = `r${g.turn}`;
      this.resultAt = performance.now();
      this.ensureStopped(g);
      this.celebrate(g.result);
    }
    if (g.phase === 'double' && this.doubleKey !== `d${g.turn}`) this.flipCoin(g.coin);
    if (g.phase === 'doubleResult' && this.doubleKey === `d${g.turn}`) {
      this.doubleKey = `dr${g.turn}`;
      this.showCoinFace(g.coin);
    }
    this.renderHud(s);
  }

  private spin(g: any) {
    this.spinKey = `s${g.turn}`;
    this.tweens.forEach((t) => t.kill());
    gsap.fromTo(this.lever.scale, { y: 1 }, { y: -0.75, duration: 0.25, yoyo: true, repeat: 1, ease: 'power2.in' });
    sfx.whoosh();
    const reels: SymbolId[] = g.reels;
    const total = g.spinMs / 1000;
    const durs = [1.5, 2.2, g.tease ? total - 0.3 : 2.9];
    this.spinT0 = performance.now() - (g.spinElapsed ?? 0);
    this.spinEnd = this.spinT0 + (durs[2] + 0.16) * 1000;
    this.teasing = false;
    this.bulbSpeed = 8;
    this.reels.forEach((reel, i) => {
      const nearMiss = g.tease && i === 2 && reels[2] !== reels[0] ? reels[0] : undefined;
      const dist = reel.prepare(reels[i], Math.round(durs[i] * 15), nearMiss);
      const tw = gsap.to(reel, {
        offset: dist,
        duration: durs[i],
        delay: i * 0.08,
        ease: g.tease && i === 2 ? 'power4.out' : 'back.out(0.9)',
        onUpdate: () => {
          reel.layout();
          const idx = Math.floor(reel.offset / ROW);
          if (idx !== reel.lastIdx) {
            reel.lastIdx = idx;
            sfx.tick(0.1);
          }
        },
        onComplete: () => {
          sfx.thunk();
          if (i === 1 && g.tease) {
            this.teasing = true;
            this.bulbSpeed = 18;
          }
          if (i === 2) {
            this.teasing = false;
            this.bulbSpeed = 2;
          }
        },
      });
      this.tweens.push(tw);
    });
  }

  private ensureStopped(g: any) {
    if (!g.reels) return;
    this.reels.forEach((reel, i) => {
      if (reel.strip[reel.strip.length - 2] !== g.reels[i]) {
        reel.prepare(g.reels[i], 0);
        reel.offset = (reel.strip.length - 3) * ROW;
      }
      gsap.killTweensOf(reel);
      reel.offset = (reel.strip.length - 3) * ROW;
      reel.layout();
    });
    this.teasing = false;
  }

  protected celebrate(r: any) {
    if (!r) return;
    this.payline.alpha = 1;
    const mids = this.reels.map((x) => x.middle());
    if (r.kind === 'jackpot') {
      sfx.bigWin();
      this.bulbSpeed = 25;
      this.fx.burst(800, MID_Y, { count: 250, speed: [500, 1400], life: [1.8, 3.2] });
      this.fx.burst(800, 300, { count: 40, shape: 'glyph', glyphs: ['💰', '💎', '🍾'], size: [40, 70], speed: [400, 1000] });
      mids.forEach((m) => gsap.to(m.scale, { x: 1.3, y: 1.3, duration: 0.25, yoyo: true, repeat: 7 }));
    } else if (r.kind === 'triple') {
      sfx.win();
      this.fx.burst(800, MID_Y, { count: 120, speed: [300, 1000] });
      mids.forEach((m) => gsap.to(m.scale, { x: 1.2, y: 1.2, duration: 0.2, yoyo: true, repeat: 5 }));
    } else if (r.kind === 'pair') {
      sfx.coin();
      this.fx.burst(800, MID_Y, { count: 30, speed: [200, 500], life: [0.6, 1.2] });
    } else if (r.kind === 'skull') {
      sfx.lose();
      gsap.fromTo(this.flash, { alpha: 0.55 }, { alpha: 0, duration: 1.2 });
    } else if (r.kind === 'beer') {
      sfx.lose();
      this.fx.burst(800, 100, { count: 25, shape: 'glyph', glyphs: ['🍺'], size: [40, 70], speed: [100, 400], angle: [0, Math.PI], gravity: 600 });
    } else sfx.thunk();
  }

  protected flipCoin(face: number) {
    this.doubleKey = `d${this.resultKey.slice(1)}`;
    this.coin.removeChildren().forEach((c) => c.destroy());
    const dim = new Graphics().rect(-800, -MID_Y, 1600, 900).fill({ color: '#000', alpha: 0.55 });
    const disc = new Graphics().circle(0, 0, 130).fill('#ffcf4d').stroke({ width: 12, color: '#b8860b' });
    const label = txt('?', { fontFamily: TITLE_FONT, fontSize: 110, fill: '#5a3a00' });
    this.coin.addChild(dim, disc, label);
    (this.coin as any).label = label;
    (this.coin as any).disc = disc;
    this.coin.visible = true;
    let n = 0;
    const flips = 12;
    const step = () => {
      gsap.to(disc.scale, {
        x: 0.05, duration: 0.1, yoyo: true, repeat: 1, ease: 'sine.inOut',
        onRepeat: () => {
          label.text = n % 2 ? '×2' : '💀';
          sfx.tick(0.2);
        },
        onComplete: () => {
          n++;
          if (n < flips) step();
        },
      });
    };
    gsap.fromTo(this.coin.scale, { x: 0.3, y: 0.3 }, { x: 1, y: 1, duration: 0.4, ease: 'back.out(2)' });
    sfx.coinToss(2.4);
    step();
    void face;
  }

  protected showCoinFace(face: number) {
    const label = (this.coin as any).label as Text | undefined;
    if (!label) return;
    gsap.killTweensOf((this.coin as any).disc.scale);
    (this.coin as any).disc.scale.x = 1;
    label.text = face ? '×2' : '💀';
    if (face) {
      sfx.bigWin();
      this.fx.burst(800, MID_Y, { count: 150, speed: [300, 1100] });
    } else {
      sfx.lose();
      gsap.fromTo(this.flash, { alpha: 0.5 }, { alpha: 0, duration: 1 });
    }
    gsap.fromTo(this.coin.scale, { x: 1.4, y: 1.4 }, { x: 1, y: 1, duration: 0.5, ease: 'back.out(3)' });
  }

  private renderHud(s: any) {
    const g = s.game;
    const active = this.ctx.player(g.active);
    const voters = (v: string) =>
      Object.entries(g.votes)
        .filter(([, x]) => x === v)
        .map(([id]) => {
          const p = this.ctx.player(id);
          const ok = g.voteResults[id];
          const st = g.streak?.[id] ?? 0;
          return p ? `<span title="${p.name}" style="${ok === false ? 'opacity:.35' : ''}">${avatarHtml(p.avatar, p.color, 30)}${ok === true ? '✅' : ''}${st ? `<small style="color:#ffcf4d">🔮${st}</small>` : ''}</span>` : '';
        })
        .join('');
    const u = isSoft() ? '' : ' 🍺';
    const ranking = [...g.order]
      .sort((a: string, b: string) => g.cagnotte[b] - g.cagnotte[a])
      .map((id: string, i: number) => {
        const p = this.ctx.player(id);
        return `<div class="row" style="${id === g.active ? 'background:rgba(255,207,77,.15);border-radius:10px;padding:2px 6px' : 'padding:2px 6px'}">
          <b style="width:26px;color:#ffcf4d">${i + 1}.</b>${this.playerTag(id)}<b style="margin-left:auto;font-size:22px">${g.cagnotte[id]}</b> 🍺</div>`;
      })
      .join('');
    let status = '';
    if (g.phase === 'turn') {
      const wait = (g.waitingVotes ?? []).map((id: string) => this.ctx.player(id)?.name).filter(Boolean);
      status = wait.length ? `🔒 On attend les paris de ${esc(wait.join(', '))}` : 'Tire le levier sur ton téléphone !';
      if (g.betsClosed) status += '<div style="font-size:15px;color:#ff9aa8;margin-top:4px">Paris fermés jusqu’à la fin</div>';
    }
    if (g.phase === 'spin') status = 'Ça tourne…';
    if (g.phase === 'result' && g.doubleOffered) status = 'Encaisser ou QUITTE OU DOUBLE ?';
    if (g.phase === 'double') status = 'Quitte ou double…';
    if (g.phase === 'final') status = 'Fin des tours !';
    const result = g.result && g.phase !== 'turn' ? g.result.label : g.phase === 'final' ? 'Place à la Grande Distribution…' : '';
    // verdict lisible de loin pour les parieurs : GAGNÉ : +n / PERDU : n à boire
    const r = g.result && g.phase !== 'turn' ? g.result : null;
    const verdict = !r
      ? ''
      : r.gain > 0
        ? `<div style="font-size:46px;color:#2ee88a;line-height:1.1">GAGNÉ : +${r.gain} 🍺</div>`
        : `<div style="font-size:46px;color:#ff7a85;line-height:1.1">PERDU : ${r.culsec ? 'CUL SEC 🥃' : r.drink ? `${r.drink} 🍺 à boire` : '0'}</div>`;
    this.hud.innerHTML = `
      <div class="hud-box" style="left:30px;top:40px;width:400px;text-align:center">
        <div class="hud-sub">TOUR ${Math.min(g.round, g.rounds)} / ${g.rounds}</div>
        <div style="margin:8px 0">${active ? avatarHtml(active.avatar, active.color, 110) : ''}</div>
        <div class="hud-title" style="color:${active?.color}">${active ? esc(active.name) : ''}</div>
        <div style="font-size:20px;margin-top:6px">${status}</div>
      </div>
      <div class="hud-box" style="left:30px;top:420px;width:400px">
        ${
          g.betsClosed && !Object.keys(g.votes ?? {}).length
            ? '<div style="font-family:var(--title);font-size:30px;color:#ff9aa8;text-align:center;margin:6px 0">🔒 PARIS FERMÉS</div><div class="hud-sub" style="text-align:center;margin-bottom:8px">Plus personne ne peut faire une série de 3 bons pronos d’ici la fin : on ne parie plus, le levier est libre.</div>'
            : g.phase === 'turn' && !(g.voters ?? []).length
            ? '<div class="hud-sub" style="margin-bottom:8px">Pas de pari sur ce tirage : personne ne peut encore faire une série de 3.</div>'
            : `<div class="hud-sub" style="margin-bottom:8px">Les autres parient sur le tirage :</div>
        <div style="display:flex;gap:12px">
          <div style="flex:1"><b style="color:#2ee88a">👍 Gagné</b><div class="vote-col">${voters('win')}</div></div>
          <div style="flex:1"><b style="color:#ff7a85">👎 Perdu</b><div class="vote-col">${voters('lose')}</div></div>
        </div>`
        }
        ${g.betsClosed ? '' : '<div class="hud-sub" style="font-size:14px;margin-top:8px">🔮 3 bons pronos d’affilée = 1 gorgée à distribuer<br>Te tromper ne coûte rien.</div>'}
      </div>
      <div class="hud-box" style="left:1215px;top:40px;width:360px">
        <div class="hud-title" style="font-size:22px;margin-bottom:8px">CAGNOTTES</div>
        <div class="chips-list">${ranking}</div>
      </div>
      <div class="hud-box pt" style="left:1215px;top:${120 + g.order.length * 36}px;width:360px">
        <div class="pt-sec win"><div class="pt-h">✅ GAINS · dans la cagnotte</div>
          <div class="pt-row"><span>🍒🍒🍒</span><b>+1${u}</b></div><div class="pt-row"><span>🍋🍋🍋</span><b>+2${u}</b></div>
          <div class="pt-row"><span>🔔🔔🔔</span><b>+3${u}</b></div><div class="pt-row"><span>💎💎💎</span><b>+5${u}</b></div>
          <div class="pt-row"><span>2 identiques</span><b>+1${u}</b></div></div>
        <div class="pt-sec jack"><div class="pt-h">⭐ JACKPOT</div><div class="pt-row"><span class="seven">777</span><b>vole la moitié de la cagnotte du 1er</b></div></div>
        <div class="pt-sec lose"><div class="pt-h">❌ PERTES</div>
          ${isSoft() ? '<div class="pt-row"><span>🍺</span><b>−1 par 🍺, tout de suite</b></div><div class="pt-row"><span>💀💀💀</span><b>−½ cagnotte</b></div>' : '<div class="pt-row"><span>🍺🍺</span><b>bois 1, tout de suite</b></div><div class="pt-row"><span>💀💀💀</span><b>CUL SEC 🥃</b></div>'}</div>
      </div>
      <div style="position:absolute;left:500px;top:690px;width:600px;text-align:center;font-family:var(--title);font-size:${result.length > 40 ? 24 : 32}px;color:#ffcf4d;padding:0 16px">${verdict}${esc(result)}</div>`;
  }

  tick(dt: number) {
    this.t += dt;
    this.fx.update(dt);
    const phase = Math.floor(this.t * this.bulbSpeed);
    this.bulbs.forEach((b, i) => (b.alpha = (i + phase) % 3 === 0 ? 1 : 0.3));
    if (this.teasing) {
      this.teaseTimer -= dt;
      if (this.teaseTimer <= 0) {
        this.teaseTimer = 0.55;
        sfx.heartbeat();
      }
      this.payline.alpha = 0.5 + Math.sin(this.t * 20) * 0.5;
    }
  }

  destroy() {
    this.tweens.forEach((t) => t.kill());
    this.reels.forEach((r) => gsap.killTweensOf(r));
    gsap.killTweensOf([this.lever.scale, this.coin.scale, this.flash]);
    super.destroy();
  }
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
