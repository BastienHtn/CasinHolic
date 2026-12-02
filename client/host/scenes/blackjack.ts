import { Container, Graphics, Text } from 'pixi.js';
import gsap from 'gsap';
import { isRed, type Card } from '../../../shared/blackjack.ts';
import { sfx } from '../sfx.ts';
import { Scene, TITLE_FONT, avatarHtml, esc, txt, type Ctx } from './base.ts';

// Table vue de dessus : la banque en haut, les joueurs en arc de cercle en bas.
export const TABLE = { cx: 800, cy: 40, rx: 760, ry: 700 };
export const SHOE = { x: 1270, y: 150 };
export const DEALER_POS = { x: 800, y: 200 };
export const CARD_W = 74;
export const CARD_H = 104;
const DEAL_MS = 0.42; // doit suivre CARD_MS du serveur

export interface CardSlot { key: string; card: Card | null; x: number; y: number; rot: number; order: number; seat: string }

/** Position (vue de dessus) de la place n°i sur n autour de l'arc de la table. */
export function seatPos(i: number, n: number) {
  const a0 = Math.PI * 0.86;
  const a1 = Math.PI * 0.14;
  const t = n === 1 ? 0.5 : i / (n - 1);
  const a = a0 + (a1 - a0) * t;
  return { x: TABLE.cx + Math.cos(a) * TABLE.rx * 0.78, y: TABLE.cy + Math.sin(a) * TABLE.ry * 0.86, angle: a };
}

function drawCard(c: Card | null, scale = 1) {
  const g = new Container();
  const face = new Container();
  const back = new Container();
  const w = CARD_W * scale;
  const h = CARD_H * scale;
  const shadow = new Graphics().roundRect(-w / 2 + 3, -h / 2 + 4, w, h, 8).fill({ color: '#000', alpha: 0.4 });
  g.addChild(shadow);
  const fb = new Graphics().roundRect(-w / 2, -h / 2, w, h, 8).fill('#fffaf0').stroke({ width: 2, color: '#cfc4a8' });
  face.addChild(fb);
  if (c) {
    const col = isRed(c.s) ? '#c8102e' : '#161616';
    const r = txt(c.r, { fontFamily: TITLE_FONT, fontSize: 24 * scale, fill: col });
    r.position.set(-w / 2 + 14 * scale, -h / 2 + 16 * scale);
    const s1 = txt(c.s, { fontSize: 18 * scale, fill: col });
    s1.position.set(-w / 2 + 14 * scale, -h / 2 + 36 * scale);
    const big = txt(c.s, { fontSize: 44 * scale, fill: col });
    big.position.set(4 * scale, 10 * scale);
    face.addChild(r, s1, big);
  }
  const bb = new Graphics().roundRect(-w / 2, -h / 2, w, h, 8).fill('#8c1027').stroke({ width: 3, color: '#e8c56a' });
  for (let k = -3; k <= 3; k++) bb.moveTo(-w / 2 + 6, k * 14 * scale).lineTo(w / 2 - 6, k * 14 * scale + 18 * scale);
  bb.stroke({ width: 2, color: '#b8304a', alpha: 0.7 });
  bb.roundRect(-w / 2 + 6, -h / 2 + 6, w - 12, h - 12, 5).stroke({ width: 1.5, color: '#e8c56a', alpha: 0.7 });
  back.addChild(bb);
  g.addChild(face, back);
  face.visible = !!c;
  back.visible = !c;
  (g as any).face = face;
  (g as any).back = back;
  return g;
}

export class BlackjackScene extends Scene {
  table = new Container();
  cardLayer = new Container();
  /** Carte décisive à montrer au ralenti ('pid:k' ou 'd:k'). */
  suspKey: string | null = null;
  dim = new Graphics();
  sprites = new Map<string, { c: Container; card: Card | null; x: number; y: number; rot: number }>();
  slots: CardSlot[] = [];
  phase = '';
  round = 0;
  resultKey = '';
  seats = new Map<string, { x: number; y: number; angle: number }>();
  cardScale = 1;
  bannerTop = 20;

  constructor(ctx: Ctx, hud: HTMLDivElement) {
    super(ctx, hud);
    this.drawTable();
    this.dim.rect(0, 0, 1600, 900).fill('#000');
    this.dim.alpha = 0;
    this.root.addChild(this.table, this.dim, this.cardLayer, this.fx);
  }

  protected drawTable() {
    const g = new Graphics();
    const { cx, cy, rx, ry } = TABLE;
    // ombre, bourrelet en cuir, feutre
    g.ellipse(cx, cy + 14, rx + 30, ry + 30).fill({ color: '#000', alpha: 0.4 });
    g.ellipse(cx, cy, rx + 26, ry + 26).fill('#4a1c0c');
    g.ellipse(cx, cy, rx + 6, ry + 6).fill('#c9a13b');
    g.ellipse(cx, cy, rx, ry).fill('#0d6b3d');
    g.ellipse(cx, cy, rx * 0.93, ry * 0.93).stroke({ width: 3, color: '#e8c56a', alpha: 0.6 });
    // arc de texte et cases de mise
    g.ellipse(cx, cy, rx * 0.56, ry * 0.55).stroke({ width: 2, color: '#e8c56a', alpha: 0.45 });
    this.table.addChild(g);
    const t1 = txt('BLACK JACK PAIE ×2', { fontFamily: TITLE_FONT, fontSize: 30, fill: '#e8c56a' });
    t1.position.set(cx, cy + ry * 0.47);
    t1.alpha = 0.85;
    const t2 = txt('LA BANQUE TIRE JUSQU’À 17', { fontFamily: TITLE_FONT, fontSize: 20, fill: '#f3e9c6' });
    t2.position.set(cx, cy + ry * 0.47 + 36);
    t2.alpha = 0.7;
    // sabot
    const shoe = new Graphics().roundRect(SHOE.x - 55, SHOE.y - 45, 110, 90, 10).fill('#5a0714').stroke({ width: 3, color: '#e8c56a' });
    shoe.roundRect(SHOE.x - 40, SHOE.y - 30, 80, 60, 6).fill('#8c1027');
    this.table.addChild(t1, t2, shoe);
  }

  /** Calcule où chaque carte doit être posée (vue de dessus). Partagé avec la scène 3D. */
  layout(g: any): CardSlot[] {
    const hands: any[] = g.hands ?? [];
    const n = hands.length;
    this.cardScale = n > 7 ? 0.78 : 1;
    this.seats.clear();
    const out: CardSlot[] = [];
    // ordre de distribution : 1re tournée (joueurs puis banque), 2e tournée, puis les cartes tirées
    hands.forEach((h, i) => {
      const s = seatPos(i, n);
      this.seats.set(h.pid, s);
      const step = 26 * this.cardScale;
      h.cards.forEach((c: Card, k: number) => {
        const order = k < 2 ? k * (n + 1) + i : 1000 + k;
        out.push({ key: `${h.pid}:${k}`, card: c, x: s.x - ((h.cards.length - 1) * step) / 2 + k * step, y: s.y - k * 6, rot: (s.angle - Math.PI / 2) * 0.6, order, seat: h.pid });
      });
    });
    const dc: (Card | null)[] = g.dealer?.cards ?? [];
    dc.forEach((c, k) => {
      const order = k < 2 ? k * (n + 1) + n : 1000 + k;
      out.push({ key: `d:${k}`, card: c, x: DEALER_POS.x - ((dc.length - 1) * 40) / 2 + k * 40, y: DEALER_POS.y, rot: 0, order, seat: 'd' });
    });
    return out;
  }

  update(s: any) {
    const g = s.game;
    if (g.round !== this.round) {
      this.round = g.round;
      this.clearCards();
    }
    if (g.phase !== this.phase) {
      if (g.phase === 'deal') sfx.whoosh();
      if (g.phase === 'dealer') sfx.heartbeat();
      if (g.phase === 'turn') sfx.beep();
    }
    this.phase = g.phase;
    this.suspKey = g.suspense?.key ?? null;
    this.slots = this.layout(g);
    this.syncCards();
    if (g.phase === 'result' && this.resultKey !== `r${g.round}`) {
      this.resultKey = `r${g.round}`;
      this.celebrate(g);
    }
    this.renderHud(s);
  }

  protected clearCards() {
    this.sprites.forEach((sp) => {
      gsap.killTweensOf([sp.c, sp.c.position, sp.c.scale]);
      sp.c.destroy({ children: true });
    });
    this.sprites.clear();
  }

  /** Crée / déplace / retourne les cartes 2D selon le placement calculé. */
  protected syncCards() {
    const deal = this.phase === 'deal';
    const fresh = this.slots.filter((sl) => !this.sprites.has(sl.key)).sort((a, b) => a.order - b.order);
    fresh.forEach((sl, idx) => {
      const slow = sl.key === this.suspKey;
      const c = drawCard(slow ? null : sl.card, this.cardScale);
      c.position.set(SHOE.x, SHOE.y);
      c.rotation = -0.4;
      c.scale.set(0.6);
      this.cardLayer.addChild(c);
      if (slow) {
        this.sprites.set(sl.key, { c, card: sl.card, x: sl.x, y: sl.y, rot: sl.rot });
        this.slowMo2D(c, sl);
        return;
      }
      const delay = deal ? sl.order * DEAL_MS : idx * 0.15;
      gsap.to(c.position, { x: sl.x, y: sl.y, duration: 0.45, delay, ease: 'power2.out', onStart: () => sfx.chip() });
      gsap.to(c, { rotation: sl.rot, duration: 0.45, delay });
      gsap.to(c.scale, { x: 1, y: 1, duration: 0.45, delay });
      this.sprites.set(sl.key, { c, card: sl.card, x: sl.x, y: sl.y, rot: sl.rot });
    });
    for (const sl of this.slots) {
      const sp = this.sprites.get(sl.key)!;
      if (!fresh.includes(sl) && (sp.x !== sl.x || sp.y !== sl.y)) {
        gsap.to(sp.c.position, { x: sl.x, y: sl.y, duration: 0.3 });
        sp.x = sl.x;
        sp.y = sl.y;
      }
      // carte cachée de la banque qui se retourne
      if (!sp.card && sl.card) {
        sp.card = sl.card;
        const nc = drawCard(sl.card, this.cardScale);
        nc.position.copyFrom(sp.c.position);
        nc.rotation = sp.c.rotation;
        nc.scale.x = 0;
        this.cardLayer.addChild(nc);
        gsap.to(sp.c.scale, { x: 0, duration: 0.18, onComplete: () => sp.c.destroy({ children: true }) });
        gsap.to(nc.scale, { x: 1, duration: 0.22, delay: 0.18 });
        sp.c = nc;
        sfx.thunk();
      }
    }
  }

  /**
   * Ralenti de la carte décisive (~2,8 s, comme SUSPENSE_MS côté serveur) : elle arrive de dos en gros plan,
   * la table s'assombrit, elle se retourne de plus en plus lentement sur un « bass drop », puis rejoint sa place.
   */
  protected slowMo2D(c: Container, sl: CardSlot) {
    const S = 2.6;
    const tl = gsap.timeline();
    sfx.bassDrop();
    tl.to(this.dim, { alpha: 0.62, duration: 0.5 }, 0);
    tl.to(c.position, { x: 800, y: 430, duration: 0.8, ease: 'power2.out' }, 0);
    tl.to(c, { rotation: 0, duration: 0.8 }, 0);
    tl.to(c.scale, { x: S, y: S, duration: 0.8, ease: 'power2.out' }, 0);
    // retournement : la première moitié va vite, la seconde ralentit fort
    tl.to(c.scale, { x: 0, duration: 0.5, ease: 'power1.in' }, 0.8);
    tl.add(() => {
      const nc = drawCard(sl.card, this.cardScale);
      nc.position.copyFrom(c.position);
      nc.scale.set(0, S);
      this.cardLayer.addChild(nc);
      c.destroy({ children: true });
      const sp = this.sprites.get(sl.key);
      if (sp) sp.c = nc;
      gsap
        .timeline()
        .to(nc.scale, { x: S, duration: 0.85, ease: 'expo.out', onComplete: () => sfx.slam() })
        .to(nc.scale, { x: S * 1.08, y: S * 1.08, duration: 0.12, yoyo: true, repeat: 1 })
        .to(nc.position, { x: sl.x, y: sl.y, duration: 0.4, ease: 'power2.inOut' }, '+=0.15')
        .to(nc, { rotation: sl.rot, duration: 0.4 }, '<')
        .to(nc.scale, { x: 1, y: 1, duration: 0.4, ease: 'power2.inOut' }, '<')
        .to(this.dim, { alpha: 0, duration: 0.4 }, '<');
    }, 1.3);
  }

  protected celebrate(g: any) {
    const outs = Object.values(g.outcome ?? {}) as any[];
    if (outs.some((o) => o.result === 'blackjack')) sfx.bigWin();
    else if (outs.some((o) => o.give)) sfx.win();
    else sfx.lose();
    for (const [pid, o] of Object.entries(g.outcome ?? {}) as [string, any][]) {
      const s = this.seats.get(pid);
      if (s && o.give) this.fx.burst(s.x, s.y, { count: o.result === 'blackjack' ? 120 : 40, speed: [200, 700] });
    }
  }

  /** Position écran (virtuelle) des étiquettes de chaque place. La 3D la surcharge (projection). */
  protected labelPos(pid: string) {
    const s = this.seats.get(pid)!;
    return { x: s.x, y: s.y + CARD_H * 0.5 * this.cardScale + 14 };
  }
  protected dealerLabelPos() {
    return { x: DEALER_POS.x, y: DEALER_POS.y - CARD_H / 2 - 44 };
  }

  protected renderHud(s: any) {
    const g = s.game;
    const outs = g.outcome ?? {};
    const tag: Record<string, string> = { win: '<b class="bjo w">GAGNÉ</b>', blackjack: '<b class="bjo w">⭐ BLACK JACK</b>', push: '<b class="bjo">ÉGALITÉ</b>', lose: '<b class="bjo l">PERDU</b>', bust: '<b class="bjo l">SAUTÉ</b>' };
    const labels = (g.hands ?? [])
      .map((h: any) => {
        const p = this.ctx.player(h.pid);
        if (!p || !this.seats.has(h.pid)) return '';
        const pos = this.labelPos(h.pid);
        const o = outs[h.pid];
        let st = '';
        if (h.status === 'bust') st = tag.bust;
        else if (h.status === 'blackjack') st = '<b class="bjo w">⭐ BJ</b>';
        if (o) st = tag[o.result] + (o.give ? ` <b class="bjo w">donne ${o.give}</b>` : o.drink ? ` <b class="bjo l">boit ${o.drink}</b>` : '');
        const active = g.active === h.pid;
        return `<div class="bj-seat ${active ? 'active' : ''}" style="left:${pos.x}px;top:${pos.y}px;--c:${p.color}">
          <div class="who">${avatarHtml(p.avatar, p.color, 34)}<span>${esc(p.name)}</span></div>
          <div class="line"><span class="chip" style="background:${p.color}">${h.bet}${h.doubled ? '×2' : ''}</span><span class="tot ${h.total > 21 ? 'bust' : ''}">${h.total}</span>${st}</div></div>`;
      })
      .join('');
    const dp = this.dealerLabelPos();
    const dealer = g.dealer?.cards?.length ? `<div class="bj-dealer" style="left:${dp.x}px;top:${dp.y}px">BANQUE <span class="tot ${g.dealer.total > 21 ? 'bust' : ''}">${g.dealer.total}${g.dealer.cards.includes(null) ? ' + ?' : ''}</span>${g.dealer.blackjack ? ' ⭐' : ''}</div>` : '';
    let banner = `MAIN ${g.round} / ${g.rounds} — Faites vos mises !`;
    const act = g.active ? this.ctx.player(g.active) : null;
    if (g.phase === 'deal') banner = 'Distribution…';
    if (g.phase === 'turn' && act) banner = `Au tour de <span style="color:${act.color}">${esc(act.name)}</span> : carte ou stop ?`;
    if (g.phase === 'dealer') banner = 'La banque joue…';
    if (g.phase === 'result') banner = g.dealer.total > 21 ? 'La banque saute !' : `La banque fait ${g.dealer.total}`;
    const waiting =
      g.phase === 'bet'
        ? `<div class="hud-box" style="left:500px;top:380px;width:600px;text-align:center"><div class="hud-sub">Mises</div><div style="justify-content:center;display:flex;flex-wrap:wrap;gap:14px;margin-top:8px">${s.players
            .filter((p: any) => p.connected)
            .map((p: any) => {
              const b = g.bets.find((x: any) => x.pid === p.id);
              return `<span style="display:inline-flex;align-items:center;gap:6px;opacity:${g.locked.includes(p.id) ? 1 : 0.45}">${avatarHtml(p.avatar, p.color, 30)}${b ? `<span class="chip" style="background:${p.color}">${b.amount}</span>` : ''}${g.locked.includes(p.id) ? '✔' : '…'}</span>`;
            })
            .join('')}</div></div>`
        : '';
    this.hud.innerHTML = `<div class="hud-box" style="left:420px;top:${this.bannerTop}px;width:760px;height:64px;display:flex;align-items:center;justify-content:center"><div class="hud-title" style="font-size:30px">${banner}</div></div>${dealer}${labels}${waiting}`;
  }

  tick(dt: number) {
    this.fx.update(dt);
  }

  destroy() {
    this.clearCards();
    super.destroy();
  }
}

void Text;
