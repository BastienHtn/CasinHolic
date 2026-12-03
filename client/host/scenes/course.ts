import { Container, Graphics, Text } from 'pixi.js';
import gsap from 'gsap';
import { HORSES, payoutLabel } from '../../../shared/game-data.ts';
import { sfx } from '../sfx.ts';
import { EMOJI_FONT, Scene, TITLE_FONT, avatarHtml, esc, lerp, txt, type Ctx } from './base.ts';

const LANE_TOP = 170;
const LANE_H = 100;
const START_X = 400;
const FINISH_X = 1480;
const laneY = (i: number) => LANE_TOP + i * LANE_H + LANE_H / 2;

const COATS = ['#6b3a1e', '#2a1c14', '#c9a77a', '#8b4513', '#e8e0d0', '#4a2a14'];

/** Cheval de course de profil (tourné vers la droite) avec son jockey ; les pattes sont animées par gallop(). */
function drawHorse(coat: string, silk: string) {
  const c = new Container();
  const dark = '#1a120c';
  const legs: Graphics[] = [];
  // pattes (pivot à la hanche / l'épaule), dessinées derrière le corps
  for (const [x, back] of [[-20, true], [-12, false], [18, true], [26, false]] as [number, boolean][]) {
    const l = new Graphics();
    l.roundRect(-4, 0, 8, 30, 4).fill(back ? shade(coat) : coat);
    l.rect(-5, 26, 10, 6).fill(dark);
    l.position.set(x, 8);
    c.addChild(l);
    legs.push(l);
  }
  const g = new Graphics();
  // queue
  g.moveTo(-34, -6).quadraticCurveTo(-56, -2, -50, 22).quadraticCurveTo(-44, 6, -32, 2).closePath().fill(dark);
  // corps
  g.ellipse(0, 0, 36, 17).fill(coat);
  // encolure et tête
  g.moveTo(22, -8).lineTo(38, -34).lineTo(50, -30).lineTo(34, 4).closePath().fill(coat);
  g.moveTo(38, -36).lineTo(62, -24).lineTo(58, -16).lineTo(40, -22).closePath().fill(coat);
  g.moveTo(40, -36).lineTo(44, -46).lineTo(47, -35).closePath().fill(coat);
  g.moveTo(30, -26).lineTo(40, -38).lineTo(36, -18).closePath().fill(dark); // crinière
  g.circle(49, -29, 2.2).fill('#000');
  // selle et jockey (casaque aux couleurs du couloir)
  g.roundRect(-10, -18, 22, 7, 3).fill('#3b2410');
  g.moveTo(-6, -16).lineTo(10, -16).lineTo(14, -40).lineTo(0, -42).closePath().fill(silk);
  g.circle(10, -48, 8).fill('#dcb55e');
  g.moveTo(1, -50).quadraticCurveTo(10, -62, 19, -50).closePath().fill(silk);
  g.moveTo(12, -34).lineTo(30, -26).stroke({ width: 4, color: silk, cap: 'round' });
  c.addChild(g);
  (c as any).legs = legs;
  c.scale.set(1.35);
  return c;
}
const shade = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.round(v * 0.72);
  return `#${((f(n >> 16) << 16) | (f((n >> 8) & 255) << 8) | f(n & 255)).toString(16).padStart(6, '0')}`;
};
/** Pattes au galop : les paires avant / arrière se croisent. */
function gallop(horse: Container, phase: number, amp: number) {
  const legs: Graphics[] = (horse as any).legs ?? [];
  legs.forEach((l, k) => (l.rotation = Math.sin(phase + (k < 2 ? 0 : Math.PI) + (k % 2) * 0.9) * 0.7 * amp));
}

export class CourseScene extends Scene {
  horses: Container[] = [];
  laneGlow = new Graphics();
  center: Text;
  flash = new Graphics();
  raceKey = '';
  resultKey = '';
  raceStart = 0;
  race: any = null;
  phase = '';
  t = 0;
  gallopT = 0;
  finished = new Set<number>();
  lastCount = 99;
  progress: number[] = HORSES.map(() => 0);

  constructor(ctx: Ctx, hud: HTMLDivElement) {
    super(ctx, hud);
    this.drawTrack();
    this.root.addChild(this.laneGlow);
    HORSES.forEach((h, i) => {
      const c = new Container();
      const dust = new Graphics().ellipse(-30, 30, 34, 8).fill({ color: '#000', alpha: 0.25 });
      // cheval dessiné en formes (pas d'emoji : certaines TV n'ont pas la police emoji)
      const horse = drawHorse(COATS[i % COATS.length], h.color);
      const bib = new Graphics().circle(0, 0, 14).fill('#ffffff').stroke({ width: 3, color: h.color });
      bib.position.set(-6, 2);
      const num = txt(String(i + 1), { fontFamily: TITLE_FONT, fontSize: 15, fill: '#111' });
      num.position.set(-6, 2);
      horse.addChild(bib, num);
      c.addChild(dust, horse);
      c.position.set(START_X, laneY(i));
      (c as any).horse = horse;
      this.horses.push(c);
      this.root.addChild(c);
    });
    this.center = txt('', { fontFamily: TITLE_FONT, fontSize: 160, fill: '#ffcf4d', stroke: { color: '#000', width: 12 } });
    this.center.position.set(940, 470);
    this.flash.rect(0, 0, 1600, 900).fill('#ffffff');
    this.flash.alpha = 0;
    this.root.addChild(this.fx, this.center, this.flash);
  }

  protected drawTrack() {
    const g = new Graphics();
    g.roundRect(330, LANE_TOP - 30, 1250, LANE_H * 6 + 60, 30).fill('#c98b4b');
    for (let i = 0; i < 6; i++) g.rect(340, LANE_TOP + i * LANE_H, 1230, LANE_H).fill(i % 2 ? '#b97a3d' : '#c4864a');
    for (let i = 0; i <= 6; i++) g.rect(340, LANE_TOP + i * LANE_H - 2, 1230, 4).fill({ color: '#fff', alpha: 0.7 });
    g.rect(START_X + 30, LANE_TOP, 6, LANE_H * 6).fill({ color: '#fff', alpha: 0.6 });
    const sq = 15;
    for (let y = 0; y < (LANE_H * 6) / sq; y++) for (let x = 0; x < 2; x++) g.rect(FINISH_X + x * sq, LANE_TOP + y * sq, sq, sq).fill((x + y) % 2 ? '#111' : '#fff');
    for (let k = 1; k < 4; k++) {
      const x = START_X + 30 + ((FINISH_X - START_X - 30) * k) / 4;
      g.rect(x - 1, LANE_TOP, 2, LANE_H * 6).fill({ color: '#fff', alpha: 0.18 });
    }
    this.root.addChild(g);
    const fin = txt('ARRIVÉE', { fontFamily: TITLE_FONT, fontSize: 22, fill: '#fff', stroke: { color: '#000', width: 4 } });
    fin.position.set(FINISH_X + 15, LANE_TOP + LANE_H * 6 + 52);
    this.root.addChild(fin);
  }

  private progressAt(h: number, t: number) {
    const T = this.race.times[h];
    const prof: number[] = this.race.profiles[h];
    if (t <= 0) return 0;
    if (t >= T) return 1 + Math.min(0.06, (t - T) * 0.05);
    const f = (t / T) * (prof.length - 1);
    const i = Math.floor(f);
    return lerp(prof[i], prof[Math.min(i + 1, prof.length - 1)], f - i);
  }

  update(s: any) {
    const g = s.game;
    this.phase = g.phase;
    if (g.phase === 'bet' && this.raceKey !== '' && !this.raceKey.endsWith(`-${g.round}`)) this.reset();
    if (g.phase === 'bet' && this.raceKey === '') this.reset();
    if (g.phase === 'race' && this.raceKey !== `race-${g.round}`) {
      this.raceKey = `race-${g.round}`;
      this.race = g.race;
      this.raceStart = performance.now() - (g.raceElapsed ?? -3500);
      this.finished.clear();
      this.lastCount = 99;
      this.rankKey = '';
      this.leader = -1;
      sfx.fanfare();
    }
    if (g.phase === 'result' && this.resultKey !== `res-${g.round}`) {
      this.resultKey = `res-${g.round}`;
      this.race = g.race;
      if (!this.raceStart) this.raceStart = performance.now() - (g.race.duration + 1) * 1000;
      const w = g.race.order[0];
      this.laneGlow.clear().rect(340, LANE_TOP + w * LANE_H, 1230, LANE_H).fill({ color: '#ffe17a', alpha: 0.35 });
      this.fx.burst(FINISH_X, laneY(w), { count: 160, speed: [300, 1100] });
      const anyWinner = Object.values(g.outcome ?? {}).some((o: any) => o.give || o.culsec);
      anyWinner ? sfx.bigWin() : sfx.lose();
    }
    this.renderHud(s);
    if (g.phase === 'race') {
      this.rankKey = '';
      this.updateRanking();
    }
  }

  private reset() {
    this.raceKey = 'bet';
    this.race = null;
    this.raceStart = 0;
    this.laneGlow.clear();
    this.center.text = '';
    // le « PARTEZ ! » s'efface en fondu : on rend le texte visible pour le compte à rebours suivant
    gsap.killTweensOf(this.center);
    this.center.alpha = 1;
    this.progress = HORSES.map(() => 0);
    this.horses.forEach((h, i) => h.position.set(START_X, laneY(i)));
  }

  private renderHud(s: any) {
    const g = s.game;
    const bettors: Record<number, string[]> = {};
    for (const b of g.bets) (bettors[b.horse] ??= []).push(`<span title="${esc(this.ctx.player(b.pid)?.name ?? '')}">${avatarHtml(this.ctx.player(b.pid)?.avatar, this.ctx.player(b.pid)?.color, 22)}${g.fixed ? "" : `<sub>${b.amount}</sub>`}</span>`);
    const lanes = HORSES.map((h, i) => {
      const o = g.odds[i];
      const pay = payoutLabel(o.payout);
      return `<div style="position:absolute;left:20px;top:${LANE_TOP + i * LANE_H + 6}px;width:300px;height:${LANE_H - 12}px;display:flex;align-items:center;gap:10px;background:rgba(0,0,0,.45);border-radius:14px;border-left:6px solid ${h.color};padding:0 10px">
        <span class="hnum" style="--hc:${h.color};font-size:22px">${i + 1}</span>
        <div style="flex:1;min-width:0"><div style="font-weight:800;font-size:17px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${h.name}</div>
        <div style="font-size:20px;line-height:1.1">${(bettors[i] ?? []).join(' ')}</div></div>
        <div style="font-family:var(--title);font-size:${o.payout === 'culsec' ? 15 : 24}px;color:${o.payout === 'culsec' ? '#c77dff' : '#ffcf4d'};text-align:right">${pay}<div style="font-size:11px;color:#9fb8a8;font-family:var(--text)">${Math.round(o.p * 100)} %</div></div>
      </div>`;
    }).join('');
    let banner = `COURSE ${g.round} / ${g.rounds} — Faites vos paris !`;
    if (g.phase === 'race') banner = `COURSE ${g.round} / ${g.rounds}`;
    let podium = '';
    if (g.phase === 'result' && g.race) {
      podium = g.race.order
        .slice(0, 3)
        .map((h: number, i: number) => `<span style="margin:0 14px">${['🥇', '🥈', '🥉'][i]} <span class="hnum" style="--hc:${HORSES[h].color}">${h + 1}</span> <b style="color:${HORSES[h].color}">${HORSES[h].name}</b></span>`)
        .join('');
      banner = '';
    }
    const outcomes =
      g.phase === 'result'
        ? Object.entries(g.outcome ?? {})
            .map(([id, o]: [string, any]) => `<span style="margin:0 10px">${this.playerTag(id)} ${o.culsec ? '<b class="outcome w">🥃 CUL SEC</b>' : o.give ? `<b class="outcome w">donne ${o.give}</b>` : `<b class="outcome l">boit ${o.drink}</b>`}</span>`)
            .join('')
        : '';
    this.hud.innerHTML = `${lanes}
      <div class="hud-box" style="left:330px;top:24px;width:1250px;height:${g.phase === 'race' ? 112 : 96}px;text-align:center;display:flex;flex-direction:column;justify-content:center">
        ${banner ? `<div class="hud-title ${g.phase === 'race' ? 'lr-title' : ''}">${banner}</div>` : ''}
        ${podium ? `<div style="font-size:26px">${podium}</div>` : ''}
        ${g.phase === 'race' ? `<div id="live-rank" class="lr">${HORSES.map((h, i) => `<div class="lr-h" data-h="${i}" style="--hc:${h.color}"><b class="lr-n"></b><span class="lr-dot">${i + 1}</span>${h.name}</div>`).join('')}</div>` : ''}
      </div>
      ${outcomes ? `<div class="hud-box" style="left:330px;top:800px;width:1250px;text-align:center;font-size:20px">${outcomes}</div>` : ''}`;
  }

  tick(dt: number) {
    this.t += dt;
    this.fx.update(dt);
    if (!this.race) {
      this.horses.forEach((h, i) => {
        (h as any).horse.y = Math.sin(this.t * 3 + i) * 3;
        gallop((h as any).horse, this.t * 2 + i, 0.12);
      });
      return;
    }
    const el = (performance.now() - this.raceStart) / 1000;
    if (el < 0) {
      const n = Math.ceil(-el);
      if (n !== this.lastCount) {
        this.lastCount = n;
        this.center.text = String(n);
        sfx.beep();
        gsap.fromTo(this.center.scale, { x: 1.6, y: 1.6 }, { x: 1, y: 1, duration: 0.4, ease: 'back.out(3)' });
      }
      return;
    }
    if (this.lastCount !== 0) {
      this.lastCount = 0;
      this.center.text = 'PARTEZ !';
      sfx.beep(true);
      gsap.fromTo(this.center, { alpha: 1 }, { alpha: 0, duration: 1.2, delay: 0.4 });
    }
    const running = this.phase === 'race';
    HORSES.forEach((_, i) => {
      const p = this.progressAt(i, el);
      const speed = Math.max(0, p - this.progress[i]) / Math.max(dt, 0.001);
      this.progress[i] = p;
      const h = this.horses[i];
      h.x = START_X + Math.min(p, 1.06) * (FINISH_X - START_X);
      (h as any).horse.y = Math.sin(this.t * 22 + i * 1.3) * (p < 1 ? 7 : 2);
      (h as any).horse.rotation = Math.sin(this.t * 22 + i) * 0.05;
      gallop((h as any).horse, this.t * 16 + i * 1.7, p < 1 ? 1 : 0.15);
      if (p < 1 && speed > 0 && Math.random() < 0.3) this.fx.burst(h.x - 40, h.y + 30, { count: 1, colors: ['#e0b080', '#a8743e'], shape: 'circle', speed: [30, 90], angle: [Math.PI * 0.9, Math.PI * 1.2], gravity: -40, size: [6, 14], life: [0.3, 0.7] });
      if (p >= 1 && !this.finished.has(i)) {
        this.finished.add(i);
        if (this.finished.size === 1) {
          sfx.shutter();
          gsap.fromTo(this.flash, { alpha: 0.9 }, { alpha: 0, duration: 0.6 });
        }
      }
    });
    if (running) {
      this.gallopT -= dt;
      if (this.gallopT <= 0 && this.finished.size < HORSES.length) {
        this.gallopT = 0.07 + Math.random() * 0.05;
        sfx.gallop(0.08 + Math.random() * 0.08);
      }
      this.updateRanking();
    }
  }

  private rankKey = '';
  private leader = -1;
  /**
   * Classement en direct : le 1er seul sur la ligne du haut, les autres en dessous dans l'ordre.
   * Chaque cheval garde son étiquette, qui glisse vers sa nouvelle place (transition CSS) :
   * quand la tête change, l'ancien leader descend et le nouveau monte, avec un éclair.
   */
  private updateRanking() {
    // un cheval qui a passé la ligne garde sa place pour de bon (ordre d'arrivée) ;
    // seuls ceux encore en course se classent selon leur avance
    const done = (h: number) => this.progress[h] >= 1;
    const order = HORSES.map((_, i) => i).sort((a, b) =>
      done(a) && done(b) ? this.race.times[a] - this.race.times[b] : done(a) !== done(b) ? (done(a) ? -1 : 1) : this.progress[b] - this.progress[a]);
    const key = order.join();
    const box = document.getElementById('live-rank');
    if (!box || key === this.rankKey) return;
    this.rankKey = key;
    order.forEach((h, k) => {
      const el = box.querySelector(`[data-h="${h}"]`) as HTMLElement | null;
      if (!el) return;
      el.classList.toggle('lead', k === 0);
      el.style.left = k === 0 ? '50%' : `${10 + (k - 1) * 20}%`;
      el.style.top = k === 0 ? '0px' : '44px';
      (el.querySelector('.lr-n') as HTMLElement).textContent = k === 0 ? '🥇' : `${k + 1}e`;
    });
    if (order[0] !== this.leader) {
      if (this.leader >= 0) {
        const el = box.querySelector(`[data-h="${order[0]}"]`) as HTMLElement | null;
        el?.classList.remove('swap');
        void el?.offsetWidth;
        el?.classList.add('swap');
        sfx.whoosh();
      }
      this.leader = order[0];
    }
  }

  destroy() {
    gsap.killTweensOf([this.center, this.center.scale, this.flash]);
    super.destroy();
  }
}
