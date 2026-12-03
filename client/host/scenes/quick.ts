import { Container, Graphics } from 'pixi.js';
import { BILL_COLORS, BOTTLES, QUICK_ARRIVE_MS, QUICK_PRIZE, QUICK_SHOW_MS, bottle } from '../../../shared/quick.ts';
import { glassHtml } from '../../shared/quick-html.ts';
import { sfx } from '../sfx.ts';
import { Scene, TITLE_FONT, avatarHtml, clamp01, ease, esc, lerp, txt, type Ctx } from './base.ts';

export const COUNTER_Y = 540; // haut du comptoir (écran 1600×900)

/** Personnage vu de face, buste au-dessus du comptoir (origine = bas du buste). */
export function drawPerson(g: Graphics, o: { suit: string; shirt?: string; tie?: string; hair: string; hat?: string }) {
  const skin = '#dcb55e';
  g.clear();
  g.moveTo(-110, 0).lineTo(-92, -150).quadraticCurveTo(0, -190, 92, -150).lineTo(110, 0).closePath().fill(o.suit);
  g.moveTo(-34, -170).lineTo(0, -60).lineTo(34, -170).closePath().fill(o.shirt ?? '#f7f3ea');
  if (o.tie) g.moveTo(-20, -168).lineTo(0, -156).lineTo(20, -168).lineTo(20, -148).lineTo(0, -156).lineTo(-20, -148).closePath().fill(o.tie);
  g.rect(-16, -196, 32, 30).fill('#b48d3c');
  g.ellipse(0, -248, 52, 60).fill(skin);
  g.circle(-18, -252, 6).fill('#3b2410');
  g.circle(18, -252, 6).fill('#3b2410');
  g.moveTo(-16, -222).quadraticCurveTo(0, -210, 16, -222).stroke({ width: 4, color: '#3b2410' });
  g.moveTo(-54, -250).quadraticCurveTo(-56, -316, 0, -312).quadraticCurveTo(56, -316, 54, -250).quadraticCurveTo(30, -290, -54, -250).closePath().fill(o.hair);
  if (o.hat) {
    g.rect(-40, -366, 80, 56).fill(o.hat);
    g.ellipse(0, -310, 66, 10).fill(o.hat);
  }
}

/**
 * Base des jeux de rapidité (2D) : bandeau, bulle du personnage, bandeau des joueurs avec leur progression
 * en direct (messages `live`), et horloge de la présentation. Les sous-classes dessinent le décor.
 */
export abstract class QuickScene extends Scene {
  stage = new Container();
  phase = '';
  round = 0;
  showStart = 0;
  playKey = '';
  resultKey = '';
  g: any = null;
  lastState: any = null;
  t = 0;

  constructor(ctx: Ctx, hud: HTMLDivElement) {
    super(ctx, hud);
    this.root.addChild(this.stage, this.fx);
  }
  private built = false;
  /** Décor construit au premier usage (les champs des sous-classes n'existent pas encore dans ce constructeur). */
  protected ensureBuilt() {
    if (this.built) return;
    this.built = true;
    this.drawStage();
  }

  protected abstract drawStage(): void;
  protected abstract bubble(g: any): string;
  protected abstract progressHtml(pid: string, progress: number, g: any): string;
  protected abstract title(g: any): string;
  /** Position de la bulle (écran virtuel). */
  protected bubbleAt() {
    return { x: 800, y: 70 };
  }
  /** Animation de la présentation / du résultat ; `st` = secondes depuis le début de la manche. */
  protected abstract animate(st: number, dt: number): void;

  onLive(d: any) {
    if (!this.g || d.game !== this.g.id) return;
    this.g.progress = { ...this.g.progress, [d.pid]: d.progress };
    const el = document.getElementById(`q-p-${d.pid}`);
    if (el) el.innerHTML = this.progressHtml(d.pid, d.progress, this.g);
    sfx.tick(0.08);
  }

  /** Secondes avant que la bulle de réflexion n'apparaisse (le temps que le personnage arrive). */
  protected get arriveS() {
    return QUICK_ARRIVE_MS[this.g?.id as 'guichet' | 'bar'] / 1000 || 0.3;
  }
  /** Contenu de la bulle : « … » animé pendant la réflexion, puis l'objectif dès que le jeu démarre. */
  private bubbleHtml(g: any) {
    return g.phase === 'show' ? '<div class="q-think"><i></i><i></i><i></i></div>' : this.bubble(g);
  }

  update(s: any) {
    this.ensureBuilt();
    const g = s.game;
    this.g = g;
    this.lastState = s;
    if (g.round !== this.round) {
      this.round = g.round;
      this.showStart = performance.now() - (g.phase === 'show' ? 0 : QUICK_SHOW_MS);
      this.onNewRound(g);
    }
    const reveal = g.phase === 'play' && this.playKey !== `p${g.round}`;
    if (reveal) {
      this.playKey = `p${g.round}`;
      sfx.beep(true);
      sfx.pop();
    }
    if (g.phase === 'result' && this.resultKey !== `r${g.round}`) {
      this.resultKey = `r${g.round}`;
      this.onResult(g);
    }
    this.phase = g.phase;
    this.renderHud(s);
    if (reveal) document.getElementById('q-bubble')?.classList.add('reveal');
  }

  protected onNewRound(_g: any) {}
  protected onResult(g: any) {
    if (g.winner) {
      sfx.bigWin();
      this.fx.burst(800, 300, { count: 120, speed: [200, 900] });
    } else sfx.lose();
  }

  protected renderHud(s: any) {
    const g = s.game;
    const ids = s.players.filter((p: any) => p.connected || g.progress[p.id] != null).map((p: any) => p.id);
    const cards = ids
      .map((id: string) => {
        const p = this.ctx.player(id);
        if (!p) return '';
        const win = g.winner === id;
        return `<div class="q-card ${win ? 'win' : ''}" style="--c:${p.color}">${avatarHtml(p.avatar, p.color, 44)}<div class="q-info"><b>${esc(p.name)}</b>
          <div class="q-prog" id="q-p-${id}">${this.progressHtml(id, g.progress[id] ?? 0, g)}</div></div>${win ? `<span class="q-win">⚡ +${QUICK_PRIZE}</span>` : ''}</div>`;
      })
      .join('');
    let status = 'Tout le monde joue sur son téléphone !';
    if (g.phase === 'show') status = `${g.id === 'bar' ? 'Le client' : 'Le croupier'} réfléchit… tenez-vous prêts !`;
    if (g.phase === 'result') {
      const w = g.winner ? this.ctx.player(g.winner) : null;
      status = w ? `⚡ <b style="color:${w.color}">${esc(w.name)}</b> le plus rapide en ${(g.winMs / 1000).toFixed(1)} s : il distribue ${QUICK_PRIZE} gorgée${QUICK_PRIZE > 1 ? 's' : ''}` : '⏱️ Temps écoulé : personne n’a réussi';
    }
    const b = this.bubbleAt();
    const showBubble = g.phase !== 'show' || (performance.now() - this.showStart) / 1000 > this.arriveS;
    this.hud.innerHTML = `
      <div class="hud-box" style="left:40px;top:24px;width:440px;text-align:center"><div class="hud-title">${this.title(g)}</div><div style="color:#9fb8a8;font-size:17px">${status}</div></div>
      <div class="q-bubble ${showBubble ? 'on' : ''}" id="q-bubble" style="left:${b.x}px;top:${b.y}px">${this.bubbleHtml(g)}</div>
      <div class="q-strip">${cards}</div>`;
  }

  /** Recale la bulle (la 3D la suit au-dessus de la tête). */
  protected placeBubble() {
    const el = document.getElementById('q-bubble');
    if (!el) return;
    const b = this.bubbleAt();
    el.style.left = `${b.x}px`;
    el.style.top = `${b.y}px`;
    if (this.phase === 'show' && !el.classList.contains('on') && (performance.now() - this.showStart) / 1000 > this.arriveS) {
      el.classList.add('on');
      sfx.pop();
    }
  }

  tick(dt: number) {
    this.ensureBuilt();
    this.t += dt;
    this.fx.update(dt);
    const st = (performance.now() - this.showStart) / 1000;
    this.animate(st, dt);
    this.placeBubble();
  }
}

// ======================================================================== Le Guichet
const CHIP_COLORS = ['#e0354f', '#2b8cff', '#3fd68c', '#e8c56a', '#111111'];
const STACKS = [600, 680, 760, 840, 920, 1000].map((x, i) => ({ x, n: 3 + ((i * 5) % 6), c: CHIP_COLORS[i % CHIP_COLORS.length] }));

export class GuichetScene extends QuickScene {
  croupier = new Graphics();
  chips: Container[] = [];
  bills = new Container();

  protected drawStage() {
    const bg = new Graphics();
    // mur en boiseries + enseigne
    bg.rect(0, 0, 1600, COUNTER_Y).fill('#2a0d14');
    for (let x = 60; x < 1600; x += 220) bg.roundRect(x, 150, 180, 330, 10).stroke({ width: 4, color: '#5a2030' });
    // enseigne suspendue par deux chaînettes, ampoules autour
    bg.rect(648, 0, 3, 24).fill('#c9963b');
    bg.rect(948, 0, 3, 24).fill('#c9963b');
    bg.roundRect(600, 18, 400, 70, 16).fill('#14060a').stroke({ width: 4, color: '#e8c56a' });
    for (let x = 612; x <= 988; x += 26) {
      bg.circle(x, 14, 4).fill('#ffe9a8');
      bg.circle(x, 92, 4).fill('#ffe9a8');
    }
    // affiches : taux du jour, jackpot
    bg.roundRect(120, 132, 220, 250, 6).fill('#e8c56a');
    bg.rect(130, 142, 200, 230).fill('#f3e6c8');
    bg.roundRect(1260, 132, 220, 250, 6).fill('#e8c56a');
    bg.rect(1270, 142, 200, 230).fill('#8c1027');
    // comptoir arrière du caissier, avec piles de jetons, caisse enregistreuse et lampe verte
    bg.rect(0, 452, 1600, 16).fill('#8a5a2b');
    bg.rect(0, 468, 1600, 80).fill('#4a2812');
    const cols = ['#e0354f', '#2b8cff', '#3fd68c', '#e8c56a', '#161616', '#6b46c1'];
    [180, 215, 250, 285, 1310, 1345, 1380, 1415].forEach((x, i) => {
      const n = 6 + ((i * 7) % 8);
      for (let k = 0; k < n; k++) bg.ellipse(x, 448 - k * 7, 16, 6).fill(k % 3 === 1 ? '#ffffff' : cols[i % cols.length]);
    });
    bg.roundRect(1130, 400, 90, 52, 6).fill('#2b2b2b');
    bg.roundRect(1140, 370, 70, 34, 4).fill('#3fd68c');
    bg.rect(395, 400, 6, 50).fill('#c9963b');
    bg.moveTo(372, 404).lineTo(424, 404).lineTo(412, 384).lineTo(384, 384).closePath().fill('#1f6b4a');
    for (const x of [520, 560, 1040]) bg.rect(x, 440, 46, 12).fill('#f5efe0');
    this.stage.addChild(bg);
    const taux = txt(['TAUX DU JOUR', '', '1 rouge … 5 €', '1 bleu … 10 €', '1 vert … 25 €', '1 or … 100 €'].join(String.fromCharCode(10)), { fontFamily: TITLE_FONT, fontSize: 19, fill: '#8c1027', align: 'center' });
    taux.position.set(230, 257);
    const jack = txt(['777', 'JACKPOT'].join(String.fromCharCode(10)), { fontFamily: TITLE_FONT, fontSize: 44, fill: '#ffe17a', align: 'center' });
    jack.position.set(1370, 257);
    this.stage.addChild(taux, jack);
    const sign = txt('CAISSE', { fontFamily: TITLE_FONT, fontSize: 44, fill: '#ffe17a' });
    sign.position.set(800, 54);
    this.stage.addChild(sign);
    // grille de guichet
    const grille = new Graphics();
    for (let x = 520; x <= 1080; x += 40) grille.rect(x, 110, 4, 130).fill({ color: '#c9963b', alpha: 0.6 });
    grille.rect(510, 106, 580, 8).fill('#c9963b');
    this.croupier.position.set(800, COUNTER_Y + 10);
    drawPerson(this.croupier, { suit: '#151515', tie: '#8c1027', hair: '#1c1c1c' });
    this.stage.addChild(this.croupier, grille);
    // comptoir
    const c = new Graphics();
    c.rect(0, COUNTER_Y, 1600, 40).fill('#8a5a2b');
    c.rect(0, COUNTER_Y + 40, 1600, 160).fill('#5a3418');
    c.rect(0, COUNTER_Y - 4, 1600, 8).fill('#e8c56a');
    for (let x = 40; x < 1600; x += 160) c.roundRect(x, COUNTER_Y + 60, 130, 120, 10).stroke({ width: 3, color: '#3f220e' });
    this.stage.addChild(c);
    for (const s of STACKS) {
      const st = new Container();
      const gg = new Graphics();
      for (let k = 0; k < s.n; k++) {
        gg.ellipse(0, -k * 9, 30, 11).fill(s.c);
        gg.ellipse(0, -k * 9, 30, 11).stroke({ width: 2, color: '#ffffff', alpha: 0.6 });
      }
      st.addChild(gg);
      st.visible = false;
      this.chips.push(st);
      this.stage.addChild(st);
    }
    this.stage.addChild(this.bills);
  }

  protected title(g: any) {
    return `SOMME ${g.round} / ${g.rounds}`;
  }
  protected bubbleAt() {
    return { x: 1010, y: 150 };
  }
  protected bubble(g: any) {
    return `<small>Le croupier demande</small><div class="q-amount">${g.target} €</div>`;
  }
  protected progressHtml(_pid: string, v: number, g: any) {
    const pct = Math.min(100, (v / g.target) * 100);
    const cls = v === g.target ? 'ok' : v > g.target ? 'over' : '';
    return `<div class="q-bar ${cls}"><i style="width:${pct}%"></i></div><span class="q-num ${cls}">${v} / ${g.target} €</span>`;
  }
  protected onResult(g: any) {
    super.onResult(g);
    // les billets du gagnant arrivent sur le comptoir
    this.bills.removeChildren();
    if (g.winner) {
      let x = 640;
      for (const v of [50, 20, 10, 5, 2, 1]) {
        if (g.target >= v) {
          const b = new Graphics().roundRect(-44, -22, 88, 44, 6).fill(BILL_COLORS[v]).stroke({ width: 2, color: '#fff', alpha: 0.6 });
          const t = txt(`${v} €`, { fontFamily: TITLE_FONT, fontSize: 18, fill: '#1d1406' });
          b.addChild(t);
          b.position.set(x, COUNTER_Y + 22);
          b.rotation = (Math.random() - 0.5) * 0.4;
          this.bills.addChild(b);
          x += 64;
        }
      }
    }
  }
  protected onNewRound() {
    this.bills.removeChildren();
    sfx.whoosh();
  }

  protected animate(st: number, _dt = 0) {
    // le croupier se penche et fait glisser les piles de jetons sur le comptoir
    this.croupier.y = COUNTER_Y + 10 + Math.sin(this.t * 2) * 3 - (st < 1.4 ? Math.sin(clamp01(st / 1.4) * Math.PI) * 18 : 0);
    STACKS.forEach((s, i) => {
      const u = ease.outCubic(clamp01((st - 0.2 - i * 0.12) / 0.5));
      const c = this.chips[i];
      c.visible = u > 0;
      c.position.set(lerp(800, s.x, u), lerp(COUNTER_Y - 30, COUNTER_Y + 24, u));
      if (u > 0 && u < 0.1 && !(c as any).clicked) {
        (c as any).clicked = true;
        sfx.chip();
      }
      if (st < 0.1) (c as any).clicked = false;
    });
  }
}

// ======================================================================== Le Bar
const LOOKS = [
  { suit: '#2b6cb0', hair: '#8a4a1c' },
  { suit: '#c05621', hair: '#1c1c1c', hat: '#3a2a1a' },
  { suit: '#6b46c1', hair: '#f2c230' },
  { suit: '#2f855a', hair: '#d9d9d9' },
  { suit: '#b83280', hair: '#3b2410' },
  { suit: '#4a5568', hair: '#c05621', hat: '#111111' },
];

export class BarScene extends QuickScene {
  customer = new Graphics();
  glass = new Graphics();
  look = LOOKS[0];

  protected drawStage() {
    const bg = new Graphics();
    bg.rect(0, 0, 1600, COUNTER_Y).fill('#1a0f24');
    // fenêtre de nuit et néon
    bg.roundRect(140, 120, 360, 260, 12).fill('#0b1a3a').stroke({ width: 8, color: '#3a2a1a' });
    for (let i = 0; i < 40; i++) bg.circle(150 + ((i * 97) % 340), 130 + ((i * 53) % 240), 1.6).fill({ color: '#fff', alpha: 0.6 });
    bg.roundRect(1120, 120, 360, 110, 20).stroke({ width: 6, color: '#ff4d8d' });
    // fond de salle : machines à sous, tables de jeu, suspensions, clients attablés
    ['#8c1027', '#2b6cb0', '#6b46c1', '#2f855a', '#8c1027', '#c05621'].forEach((c, i) => {
      const x = 560 + i * 90;
      bg.roundRect(x, 300, 70, 150, 10).fill(c);
      bg.rect(x + 12, 330, 46, 30).fill('#ffe17a');
      bg.rect(x + 8, 300, 54, 12).fill('#e8c56a');
    });
    for (const [x, felt] of [[300, '#0b5a33'], [1300, '#0b5a33']] as [number, string][]) {
      bg.moveTo(x, 250).lineTo(x - 26, 290).lineTo(x + 26, 290).closePath().fill('#1f5a3a');
      bg.rect(x - 1, 160, 2, 90).fill('#111');
      bg.circle(x, 296, 10).fill('#fff1c0');
      bg.ellipse(x, 470, 170, 34).fill('#5a2a0f');
      bg.ellipse(x, 464, 158, 28).fill(felt);
      for (const dx of [-110, 0, 110]) {
        bg.circle(x + dx, 410, 22).fill('#3b2410');
        bg.roundRect(x + dx - 30, 430, 60, 40, 12).fill(['#2f855a', '#6b46c1', '#c05621'][(dx + 110) / 110]);
      }
    }
    bg.circle(220, 465, 26).fill('#6e3512');
    bg.circle(220, 465, 18).fill('#c8102e');
    this.stage.addChild(bg);
    const neon = txt('COCKTAILS', { fontFamily: TITLE_FONT, fontSize: 50, fill: '#ffb3cf', stroke: { color: '#ff4d8d', width: 3 } });
    neon.position.set(1300, 175);
    this.stage.addChild(neon, this.customer);
    // comptoir + rail des bouteilles côté barman (au premier plan)
    const c = new Graphics();
    c.rect(0, COUNTER_Y, 1600, 36).fill('#3a2a1a');
    c.rect(0, COUNTER_Y + 36, 1600, 170).fill('#24170e');
    c.rect(0, COUNTER_Y - 4, 1600, 8).fill('#c9963b');
    this.stage.addChild(c, this.glass);
    // tabourets côté client (on ne voit que les assises au-dessus du comptoir)
    const stools = new Graphics();
    for (const x of [140, 380, 1220, 1460]) {
      stools.rect(x - 4, COUNTER_Y - 70, 8, 70).fill('#c9ced3');
      stools.ellipse(x, COUNTER_Y - 72, 46, 14).fill('#8c1027');
    }
    this.stage.addChildAt(stools, this.stage.getChildIndex(c));
    // côté barman : shaker et planche à citrons
    const props = new Graphics();
    props.roundRect(1430, COUNTER_Y - 70, 40, 70, 8).fill('#d8dee4');
    props.roundRect(1436, COUNTER_Y - 96, 28, 28, 6).fill('#c9ced3');
    props.roundRect(80, COUNTER_Y - 14, 150, 14, 4).fill('#8a5a2b');
    for (let i = 0; i < 4; i++) props.circle(105 + i * 32, COUNTER_Y - 20, 12).fill(i % 2 ? '#8fd14f' : '#ffd84a');
    this.stage.addChild(props);
    BOTTLES.forEach((b, i) => {
      const x = 280 + i * 210;
      const g = new Graphics();
      g.roundRect(x - 34, 640, 68, 110, 18).fill(b.color).stroke({ width: 3, color: '#ffffff', alpha: 0.35 });
      g.rect(x - 12, 596, 24, 48).fill(b.color);
      g.roundRect(x - 30, 680, 60, 34, 6).fill('#fdf6e3');
      this.stage.addChild(g);
      const t = txt(b.name.replace('Jus d’orange', 'Jus'), { fontSize: 15, fill: '#222', fontWeight: '800' });
      t.position.set(x, 697);
      this.stage.addChild(t);
    });
  }

  protected title(g: any) {
    return `COCKTAIL ${g.round} / ${g.rounds}`;
  }
  protected bubbleAt() {
    return { x: 1010, y: 110 };
  }
  protected bubble(g: any) {
    return `<small>${esc(g.customer ?? 'Le client')} commande :</small><div class="q-order">${glassHtml(g.target, g.target.length, 64)}
      <div class="q-names">${[...g.target].reverse().map((id: string) => `<span style="--bc:${bottle(id)?.color}">${bottle(id)?.name}</span>`).join('')}</div></div>`;
  }
  protected progressHtml(_pid: string, v: number, g: any) {
    return `${glassHtml(g.target.slice(0, v), g.target.length, 22)}<span class="q-num">${v} / ${g.target.length}</span>`;
  }
  protected onNewRound(g: any) {
    this.look = LOOKS[(g.look ?? 0) % LOOKS.length];
    drawPerson(this.customer, this.look);
    this.glass.clear();
  }
  protected onResult(g: any) {
    super.onResult(g);
    // le cocktail servi apparaît sur le comptoir devant le client
    this.glass.clear();
    if (!g.winner) return;
    const n = g.target.length;
    const h = 30;
    g.target.forEach((id: string, i: number) => this.glass.rect(770, COUNTER_Y - 12 - (i + 1) * h, 60, h).fill(bottle(id)!.glass));
    this.glass.rect(766, COUNTER_Y - 12 - n * h - 10, 4, n * h + 10).fill({ color: '#fff', alpha: 0.7 });
    this.glass.rect(830, COUNTER_Y - 12 - n * h - 10, 4, n * h + 10).fill({ color: '#fff', alpha: 0.7 });
    this.glass.rect(766, COUNTER_Y - 12, 68, 6).fill({ color: '#fff', alpha: 0.7 });
  }

  protected animate(st: number, _dt = 0) {
    // le client entre par la droite et s'accoude au comptoir ; il saute de joie quand il est servi
    const u = ease.outCubic(clamp01(st / 1.3));
    const walk = u < 1 ? Math.abs(Math.sin(st * 12)) * 12 : 0;
    const happy = this.phase === 'result' && this.g?.winner ? Math.abs(Math.sin(this.t * 8)) * 16 : 0;
    this.customer.position.set(lerp(1750, 800, u), COUNTER_Y + 10 - walk - happy);
  }
}
