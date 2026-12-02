import { Container, Graphics } from 'pixi.js';
import { payoutLabel } from '../../../shared/game-data.ts';
import { ROLL, SICBO_BETS, diceTotal, isTriple, sicboPay } from '../../../shared/sicbo.ts';
import { diceHtml, dieHtml } from '../../shared/die.ts';
import { sfx } from '../sfx.ts';
import { Scene, TITLE_FONT, avatarHtml, clamp01, ease, esc, lerp, txt, type Ctx } from './base.ts';

// ------------------------------------------------------------ repère « table » (commun 2D / 3D)
// x : gauche → droite, y : profondeur (fond → devant), h : hauteur au-dessus du tapis. Unités = pixels de l'écran 2D.
export const DIE = 64;
export const CUP_H = 150; // hauteur du gobelet (base → bouche)
export const TABLE = { x: 40, y: 150, w: 840, h: 710 };
const PRESENT = [0, 1, 2].map((i) => ({ x: 360 + i * 90, y: 690 }));
const CUP_REST = { x: 740, y: 520 };
const CUP_MID = { x: 460, y: 500 };
/** Où le croupier pose le couvercle pendant le lancer (repère table, sur le tapis à droite). */
export const LID_REST = { x: 800, y: 690 };
// le gobelet se vide légèrement à droite du centre, en hauteur : la bouche lâche les dés au-dessus du centre du tapis
const THROW_AT = { x: 600, y: 560 };
const THROW_H = 230;

export interface DieKin { x: number; y: number; h: number; rot: number; face: number; visible: boolean; tumble: number; axis: number }
export interface CupKin { x: number; y: number; h: number; tilt: number; lid: number; lidLift: number; shake: number }

const easeIO = ease.inOut;
const seg = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
const randFace = () => 1 + Math.floor(Math.random() * 6);

/**
 * Sic Bo en 2D : présentation des dés, chargement dans le gobelet, secousse, lancer, roulade, révélation.
 * Toute la cinématique est calculée dans `kin()` ; la 3D la réutilise telle quelle.
 */
export class SicBoScene extends Scene {
  table = new Graphics();
  cupG = new Container();
  lidG = new Container();
  diceG: Container[] = [];
  glow = new Graphics();
  totalTxt = txt('', { fontFamily: TITLE_FONT, fontSize: 64, fill: '#ffe17a', stroke: { color: '#000', width: 8 } });

  phase = '';
  round = 0;
  rollKey = '';
  rollStart = 0;
  rolling = false;
  final = [1, 2, 3];
  shown = [3, 4, 5];
  land: { x: number; y: number; rot: number; axis: number }[] = [];
  dice: DieKin[] = [0, 1, 2].map((i) => ({ x: PRESENT[i].x, y: PRESENT[i].y, h: 0, rot: 0, face: [3, 4, 5][i], visible: true, tumble: 0, axis: i }));
  cup: CupKin = { x: CUP_REST.x, y: CUP_REST.y, h: 0, tilt: 0, lid: 0, lidLift: 0, shake: 0 };
  faceT = 0;
  rattleT = 0;
  bounced = [0, 0, 0];
  revealed = false;
  lastState: any = null;
  chipCount = 0;
  t = 0;

  constructor(ctx: Ctx, hud: HTMLDivElement) {
    super(ctx, hud);
    this.drawTable();
    this.root.addChild(this.table, this.glow);
    this.drawCup();
    for (let i = 0; i < 3; i++) {
      const c = new Container();
      c.addChild(new Graphics());
      this.diceG.push(c);
      this.root.addChild(c);
    }
    this.root.addChild(this.cupG, this.lidG, this.fx, this.totalTxt);
    this.totalTxt.position.set(460, 300);
  }

  // ------------------------------------------------------------ dessin 2D
  protected drawTable() {
    const g = this.table;
    const { x, y, w, h } = TABLE;
    g.roundRect(x - 10, y - 10, w + 20, h + 20, 36).fill('#5a2a0f');
    g.roundRect(x, y, w, h, 30).fill('#0b5a33');
    g.roundRect(x + 14, y + 14, w - 28, h - 28, 24).stroke({ width: 3, color: '#e8c56a', alpha: 0.7 });
    g.circle(460, 620, 170).stroke({ width: 3, color: '#e8c56a', alpha: 0.35 });
    g.circle(460, 620, 120).fill({ color: '#000', alpha: 0.12 });
    const lbl = txt('SIC BO', { fontFamily: TITLE_FONT, fontSize: 46, fill: '#e8c56a' });
    lbl.alpha = 0.35;
    lbl.position.set(460, 820);
    g.addChild(lbl);
  }

  protected drawCup() {
    // gobelet doré à bande rouge, pied évasé ; origine = centre de la base
    const b = new Graphics();
    b.ellipse(0, 0, 60, 14).fill('#7a5512');
    b.moveTo(-58, 0).lineTo(-40, -22).lineTo(-48, -CUP_H).lineTo(48, -CUP_H).lineTo(40, -22).lineTo(58, 0).closePath().fill('#c9962e');
    b.moveTo(-46, -CUP_H + 12).lineTo(-44, -CUP_H + 50).lineTo(44, -CUP_H + 50).lineTo(46, -CUP_H + 12).closePath().fill('#a3122e');
    b.rect(-30, -CUP_H + 4, 10, CUP_H - 30).fill({ color: '#fff3c0', alpha: 0.35 });
    b.ellipse(0, -CUP_H, 50, 10).fill('#3a2400');
    b.ellipse(0, -CUP_H, 50, 10).stroke({ width: 4, color: '#ffe9a8' });
    this.cupG.addChild(b);
    const l = new Graphics();
    l.ellipse(0, 0, 54, 12).fill('#a87b23');
    l.moveTo(-50, 0).quadraticCurveTo(-46, -46, 0, -50).quadraticCurveTo(46, -46, 50, 0).closePath().fill('#d6a640');
    l.circle(0, -56, 10).fill('#e0354f');
    l.ellipse(-18, -26, 8, 14).fill({ color: '#fff', alpha: 0.3 });
    this.lidG.addChild(l);
  }

  protected drawDie(g: Graphics, n: number) {
    const s = DIE;
    g.clear();
    g.roundRect(-s / 2 + 3, -s / 2 + 6, s, s, 14).fill({ color: '#000', alpha: 0.3 });
    g.roundRect(-s / 2, -s / 2, s, s, 14).fill('#fffaf0').stroke({ width: 2, color: '#d9cfb5' });
    const P: Record<number, [number, number][]> = {
      1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
      5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
    };
    const red = n === 1 || n === 4;
    for (const [px, py] of P[n]) g.circle(px * 17, py * 17, n === 1 ? 10 : 6.5).fill(red ? '#c8102e' : '#161616');
  }

  // ------------------------------------------------------------ cinématique
  /** Calcule gobelet + dés à l'instant t (s) du lancer. */
  protected kin(t: number) {
    const c = this.cup;
    const d = this.dice;
    // gobelet
    let x = CUP_REST.x, y = CUP_REST.y, h = 0, tilt = 0, lid = 0, lidLift = 0, shake = 0;
    if (t >= ROLL.load) {
      const k = easeIO(seg(t, ROLL.load, ROLL.load + 0.5));
      x = lerp(CUP_REST.x, CUP_MID.x, k);
      y = lerp(CUP_REST.y, CUP_MID.y, k);
      lid = easeIO(seg(t, ROLL.load, ROLL.load + 0.35)) * (1 - easeIO(seg(t, ROLL.close, ROLL.shake)));
    }
    if (t >= ROLL.shake && t < ROLL.throw) {
      const up = easeIO(seg(t, ROLL.shake, ROLL.shake + 0.3));
      h = up * 130;
      shake = up * (1 - easeIO(seg(t, ROLL.throw - 0.25, ROLL.throw)));
      x += Math.sin(t * 31) * 22 * shake;
      y += Math.cos(t * 23) * 8 * shake;
      h += Math.abs(Math.sin(t * 27)) * 26 * shake;
      tilt = Math.sin(t * 31) * 0.16 * shake;
    }
    if (t >= ROLL.throw) {
      const k = easeIO(seg(t, ROLL.throw, ROLL.throw + 0.45));
      const back = easeIO(seg(t, 5.9, 6.9));
      x = lerp(lerp(CUP_MID.x, THROW_AT.x, k), CUP_REST.x, back);
      y = lerp(lerp(CUP_MID.y, THROW_AT.y, k), CUP_REST.y, back);
      h = lerp(lerp(130, THROW_H, k), 0, back);
      tilt = lerp(k * 2.05, 0, back);
    }
    // le couvercle est retiré et posé sur le tapis AVANT que le gobelet bascule, puis remis quand il est revenu
    lidLift = seg(t, ROLL.throw - 0.38, ROLL.throw - 0.05) * (1 - seg(t, 6.95, 7.45));
    Object.assign(c, { x, y, h, tilt, lid, lidLift, shake });

    // dés
    for (let i = 0; i < 3; i++) {
      const di = d[i];
      const p = PRESENT[i];
      di.visible = true;
      di.tumble = 0;
      if (t < ROLL.load + 0.4) {
        // présentation : petit saut chacun son tour
        const u = seg(t, 0.15 + i * 0.18, 0.65 + i * 0.18);
        Object.assign(di, { x: p.x, y: p.y, h: Math.sin(u * Math.PI) * 46, rot: Math.sin(u * Math.PI) * 0.35 * (i - 1), face: this.shown[i] });
        continue;
      }
      const t0 = ROLL.load + 0.45 + i * 0.16;
      if (t < ROLL.land - 0.4 || t < t0 + 0.4) {
        // vers la bouche du gobelet, puis dedans
        const u = easeIO(seg(t, t0, t0 + 0.4));
        const mouth = this.mouth();
        di.x = lerp(p.x, mouth.x, u);
        di.y = lerp(p.y, mouth.y, u);
        di.h = lerp(0, mouth.h + 10, u) + Math.sin(u * Math.PI) * 90;
        di.rot += 0.2;
        di.visible = u < 1;
        di.tumble = u * 6;
        continue;
      }
      // sortie du gobelet → roulade → repos
      const L = this.land[i];
      const E = this.exitPoint();
      const u = seg(t, ROLL.land - 0.35, ROLL.rest);
      di.visible = t >= ROLL.land - 0.35;
      di.x = lerp(E.x, L.x, ease.outCubic(u));
      di.y = lerp(E.y, L.y, ease.outCubic(u));
      // vol puis rebonds amortis
      const fly = 0.28;
      if (u < fly) di.h = lerp(E.h, 0, Math.pow(u / fly, 2));
      else {
        const b = (u - fly) / (1 - fly);
        const bounces = [0.34, 0.3, 0.36];
        let acc = 0;
        di.h = 0;
        for (let k = 0; k < 3; k++) {
          if (b >= acc && b < acc + bounces[k]) di.h = Math.sin(((b - acc) / bounces[k]) * Math.PI) * [52, 20, 6][k];
          acc += bounces[k];
        }
      }
      di.rot = L.rot + (1 - ease.outCubic(u)) * (6 + i * 2);
      di.tumble = (1 - ease.outQuart(u)) * (14 + i * 3);
      di.axis = L.axis;
      di.face = u < 0.82 ? this.shown[i] : this.final[i];
    }
  }

  /** Bouche du gobelet (repère table). */
  protected mouth() {
    const c = this.cup;
    return { x: c.x - Math.sin(c.tilt) * CUP_H, y: c.y, h: c.h + Math.cos(c.tilt) * CUP_H };
  }
  protected exitPoint() {
    // bouche du gobelet basculé (x − sin(2,05)·CUP_H, h + cos(2,05)·CUP_H) : au-dessus du centre
    return { x: THROW_AT.x - Math.sin(2.05) * CUP_H, y: THROW_AT.y + 6, h: THROW_H + Math.cos(2.05) * CUP_H };
  }

  private pickLanding() {
    const spots: { x: number; y: number; rot: number; axis: number }[] = [];
    while (spots.length < 3) {
      const s = { x: 345 + Math.random() * 230, y: 585 + Math.random() * 105, rot: (Math.random() - 0.5) * 0.7, axis: Math.floor(Math.random() * 3) };
      if (spots.every((o) => Math.hypot(o.x - s.x, o.y - s.y) > 95)) spots.push(s);
    }
    return spots.sort((a, b) => a.x - b.x);
  }

  // ------------------------------------------------------------ état serveur
  update(s: any) {
    const g = s.game;
    this.lastState = s;
    const newRound = g.round !== this.round;
    this.round = g.round;
    this.phase = g.phase;
    if (g.phase === 'bet' && newRound) {
      this.rolling = false;
      this.revealed = false;
      this.totalTxt.text = '';
      this.glow.clear();
      if (g.history?.[0]) this.shown = [...g.history[0]];
      this.rollKey = '';
      this.kin(0);
    }
    if (g.phase === 'bet') {
      if (g.bets.length > this.chipCount) sfx.chip();
      this.chipCount = g.bets.length;
    }
    if ((g.phase === 'roll' || g.phase === 'result') && this.rollKey !== `r${g.round}`) {
      this.rollKey = `r${g.round}`;
      this.final = g.dice;
      this.land = this.pickLanding();
      this.rolling = true;
      this.revealed = false;
      this.bounced = [0, 0, 0];
      this.rollStart = performance.now() - (g.phase === 'roll' ? g.rollElapsed ?? 0 : ROLL.end * 1000);
      sfx.whoosh();
    }
    if (g.phase === 'result' && !this.revealed) this.reveal();
    this.renderHud(s);
  }

  private reveal() {
    if (this.revealed) return;
    this.revealed = true;
    const d = this.final;
    this.shown = [...d];
    this.totalTxt.text = isTriple(d) ? `TRIPLE ${d[0]} !` : `${diceTotal(d)} · ${diceTotal(d) <= 10 ? 'PETIT' : 'GRAND'}`;
    this.totalTxt.scale.set(0.2);
    this.glow.clear();
    for (const L of this.land) this.glow.circle(L.x, L.y, 58).fill({ color: '#ffe17a', alpha: 0.28 });
    this.fx.burst(460, 620, { count: isTriple(d) ? 200 : 90, speed: [200, 800] });
    const anyWin = Object.values(this.lastState?.game?.outcomes ?? {}).some((o: any) => o.give || o.culsec);
    isTriple(d) ? sfx.bigWin() : anyWin ? sfx.win() : sfx.lose();
    if (this.lastState) this.renderHud(this.lastState);
  }

  // ------------------------------------------------------------ HUD (tapis de paris + bandeau)
  protected renderHud(s: any) {
    const g = s.game;
    const showWin = this.revealed && g.dice;
    const bettors: Record<string, string[]> = {};
    const totals: Record<string, number> = {};
    const byPlayer: Record<string, { key: string; amount: number }[]> = {};
    for (const b of g.bets) {
      const p = this.ctx.player(b.pid);
      (bettors[b.key] ??= []).push(`<span class="sb-chip" title="${esc(p?.name ?? '')}">${avatarHtml(p?.avatar, p?.color, 24)}<sub>${b.amount}</sub></span>`);
      totals[b.key] = (totals[b.key] ?? 0) + b.amount;
      (byPlayer[b.pid] ??= []).push({ key: b.key, amount: b.amount });
    }
    const cell = (key: string, label: string, cls = '') => {
      const info = SICBO_BETS[key];
      const won = showWin && sicboPay(key, g.dice) !== 0;
      return `<div class="sb-cell ${cls} ${won ? 'win' : showWin ? 'dim' : ''}"><div class="lb">${label}</div><div class="py">${payoutLabel(info.payout)}${key[0] === 'c' ? '/dé' : ''}</div><div class="bt">${(bettors[key] ?? []).join('')}</div>${totals[key] ? `<span class="sb-tot">${totals[key]}</span>` : ''}</div>`;
    };
    const board = `<div class="sb-board">
      <div class="sb-row r3">${cell('petit', 'PETIT<small>4 – 10</small>', 'big')}${cell('triple', `TRIPLE<small>${diceHtml([6, 6, 6], 16, 2)}</small>`, 'big red')}${cell('grand', 'GRAND<small>11 – 17</small>', 'big')}</div>
      <div class="sb-row r2">${cell('pair', 'PAIR')}${cell('impair', 'IMPAIR')}</div>
      <div class="sb-sub">Doubles</div>
      <div class="sb-row r6">${[1, 2, 3, 4, 5, 6].map((n) => cell('d' + n, diceHtml([n, n], 18, 2))).join('')}</div>
      <div class="sb-sub">Totaux</div>
      <div class="sb-row r7">${Array.from({ length: 14 }, (_, i) => i + 4).map((t) => cell('t' + t, String(t), t === 4 || t === 17 ? 'red' : '')).join('')}</div>
      <div class="sb-sub">Chiffres</div>
      <div class="sb-row r6">${[1, 2, 3, 4, 5, 6].map((n) => cell('c' + n, dieHtml(n, 26))).join('')}</div>
    </div>`;
    let banner = `LANCER ${g.round} / ${g.rounds} — Faites vos jeux !`;
    let sub = `${g.locked.length} / ${s.players.filter((p: any) => p.connected).length} joueurs ont validé`;
    if (g.phase === 'roll' && !this.revealed) {
      banner = `LANCER ${g.round} / ${g.rounds} — Rien ne va plus`;
      sub = 'Le croupier secoue le gobelet…';
    }
    if (showWin) {
      const d = g.dice as number[];
      banner = `${diceHtml(d, 40, 8)} <span style="margin-left:14px">${isTriple(d) ? `TRIPLE ${d[0]} !` : `TOTAL ${diceTotal(d)}`}</span>`;
      sub = isTriple(d) ? 'Triple : Petit, Grand, Pair et Impair sont perdus' : `${diceTotal(d) <= 10 ? 'Petit' : 'Grand'} · ${diceTotal(d) % 2 ? 'Impair' : 'Pair'}`;
    }
    const hist = (g.history ?? []).slice(0, 6).map((d: number[]) => `<span class="sb-h">${diceHtml(d, 16, 2)}<b>${diceTotal(d)}</b></span>`).join('');
    const outcomes =
      g.phase === 'result' && this.revealed
        ? Object.entries(g.outcomes ?? {})
            .map(([id, o]: [string, any]) => `<span style="margin:0 8px">${this.playerTag(id)} ${[o.culsec ? '<b class="outcome w">🥃 CUL SEC</b>' : '', o.give ? `<b class="outcome w">donne ${o.give}</b>` : '', o.drink ? `<b class="outcome l">boit ${o.drink}</b>` : ''].filter(Boolean).join(' · ')}</span>`)
            .join('')
        : '';
    this.hud.innerHTML = `
      <div class="hud-box" style="left:40px;top:24px;width:840px;height:104px;text-align:center;display:flex;flex-direction:column;justify-content:center;gap:4px">
        <div class="hud-title" style="display:flex;align-items:center;justify-content:center">${banner}</div><div style="color:#9fb8a8;font-size:18px">${sub}</div></div>
      ${hist ? `<div class="sb-hist" style="left:56px;top:${TABLE.y + 24}px">${hist}</div>` : ''}
      <div class="hud-box" style="left:910px;top:24px;width:670px;height:852px;padding:14px">${board}</div>
      ${outcomes ? `<div class="hud-box" style="left:40px;top:790px;width:840px;text-align:center;font-size:19px;line-height:1.9">${outcomes}</div>` : this.betsSummary(g, byPlayer)}`;
  }

  /** Bandeau des mises de chacun (lisible de loin) : avatar, nom, puis ses paris en jetons. */
  private betsSummary(g: any, byPlayer: Record<string, { key: string; amount: number }[]>) {
    const ids = Object.keys(byPlayer);
    if (!ids.length) return '';
    const rows = ids
      .map((id) => {
        const p = this.ctx.player(id);
        const locked = g.locked.includes(id);
        const bets = byPlayer[id].map((b) => `<span class="sb-bet"><b>${b.amount}</b>${esc(SICBO_BETS[b.key]?.short ?? b.key)}</span>`).join('');
        return `<div class="sb-who" style="--c:${p?.color}">${avatarHtml(p?.avatar, p?.color, 30)}<span class="nm">${esc(p?.name ?? '')}${locked ? ' ✓' : ''}</span>${bets}</div>`;
      })
      .join('');
    return `<div class="hud-box sb-sum" style="left:40px;top:770px;width:840px">${rows}</div>`;
  }

  // ------------------------------------------------------------ frame
  tick(dt: number) {
    this.t += dt;
    this.fx.update(dt);
    const t = this.rolling ? (performance.now() - this.rollStart) / 1000 : 0;
    if (this.rolling) {
      // sons : cliquetis pendant la secousse, chocs à chaque rebond
      if (t > ROLL.shake && t < ROLL.throw) {
        this.rattleT -= dt;
        if (this.rattleT <= 0) {
          this.rattleT = 0.05 + Math.random() * 0.05;
          sfx.tick(0.12 + Math.random() * 0.1);
        }
      }
      if (t >= ROLL.rest + 0.15 && !this.revealed) this.reveal();
    }
    // les dés changent de face pendant qu'ils roulent
    this.faceT -= dt;
    if (this.faceT <= 0 && this.rolling && t > ROLL.land - 0.35 && t < ROLL.rest) {
      this.faceT = 0.08;
      this.shown = this.shown.map(randFace);
    }
    this.kin(t);
    if (this.rolling) {
      this.dice.forEach((d, i) => {
        const near = d.h < 3 && t > ROLL.land - 0.2 && t < ROLL.rest;
        if (near && performance.now() - this.bounced[i] > 160) {
          this.bounced[i] = performance.now();
          sfx.thunk();
        }
      });
    }
    if (this.revealed) this.totalTxt.scale.set(Math.min(1, this.totalTxt.scale.x + dt * 4));
    this.draw2D(t);
  }

  /** Rendu Pixi de la cinématique (surchargé à vide par la 3D). */
  protected draw2D(_t: number) {
    const c = this.cup;
    this.cupG.position.set(c.x, c.y - c.h);
    this.cupG.rotation = -c.tilt;
    const m = this.mouth();
    const lidUp = c.lid * 70;
    const u = ease.inOut(c.lidLift);
    const ax = m.x - Math.sin(c.tilt) * lidUp;
    const ay = m.y - m.h - Math.cos(c.tilt) * lidUp;
    this.lidG.position.set(lerp(ax, LID_REST.x, u), lerp(ay, LID_REST.y, u) - Math.sin(u * Math.PI) * 120);
    this.lidG.rotation = -c.tilt * (1 - u);
    this.lidG.alpha = 1;
    this.dice.forEach((d, i) => {
      const cont = this.diceG[i];
      cont.visible = d.visible;
      cont.position.set(d.x, d.y - d.h);
      cont.rotation = d.rot;
      const sq = d.tumble > 0.2 ? 0.75 + 0.25 * Math.abs(Math.cos(d.tumble)) : 1;
      cont.scale.set(sq, 1 / Math.max(0.85, sq));
      const gr = cont.children[0] as Graphics;
      if ((gr as any).face !== d.face) {
        this.drawDie(gr, d.face);
        (gr as any).face = d.face;
      }
    });
  }

  destroy() {
    super.destroy();
  }
}
