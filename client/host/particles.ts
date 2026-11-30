import { Container, Graphics, Text } from 'pixi.js';

interface P {
  o: Graphics | Text;
  vx: number;
  vy: number;
  vr: number;
  life: number;
  max: number;
  g: number;
  drag: number;
  fade: boolean;
}

export interface BurstOpts {
  count?: number;
  colors?: string[];
  speed?: [number, number];
  angle?: [number, number]; // radians
  gravity?: number;
  life?: [number, number]; // secondes
  size?: [number, number];
  shape?: 'confetti' | 'circle' | 'glyph';
  glyphs?: string[];
  drag?: number;
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** Petit système de particules maison (confettis, mousse, poussière, emojis). */
export class Particles extends Container {
  private ps: P[] = [];

  burst(x: number, y: number, o: BurstOpts = {}) {
    const colors = o.colors ?? ['#ffcf4d', '#ff3d7f', '#2ee88a', '#4cc9f0', '#ffffff'];
    const [s0, s1] = o.speed ?? [300, 900];
    const [a0, a1] = o.angle ?? [0, Math.PI * 2];
    const [l0, l1] = o.life ?? [1.2, 2.4];
    const [z0, z1] = o.size ?? [6, 14];
    for (let i = 0; i < (o.count ?? 60); i++) {
      let obj: Graphics | Text;
      const size = rnd(z0, z1);
      const color = colors[(Math.random() * colors.length) | 0];
      if (o.shape === 'glyph') {
        obj = new Text({ text: o.glyphs![(Math.random() * o.glyphs!.length) | 0], style: { fontSize: size, fontFamily: 'Segoe UI Emoji, Apple Color Emoji, Noto Color Emoji, sans-serif' } });
        obj.anchor.set(0.5);
      } else if (o.shape === 'circle') {
        obj = new Graphics().circle(0, 0, size / 2).fill(color);
      } else {
        obj = new Graphics().rect(-size / 2, -size / 4, size, size / 2).fill(color);
      }
      obj.position.set(x, y);
      obj.rotation = Math.random() * 6;
      const a = rnd(a0, a1);
      const sp = rnd(s0, s1);
      const life = rnd(l0, l1);
      this.ps.push({ o: obj, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vr: rnd(-8, 8), life, max: life, g: o.gravity ?? 900, drag: o.drag ?? 0.985, fade: true });
      this.addChild(obj);
    }
  }

  update(dt: number) {
    for (let i = this.ps.length - 1; i >= 0; i--) {
      const p = this.ps[i];
      p.life -= dt;
      if (p.life <= 0) {
        p.o.destroy();
        this.ps.splice(i, 1);
        continue;
      }
      p.vx *= p.drag;
      p.vy = p.vy * p.drag + p.g * dt;
      p.o.x += p.vx * dt;
      p.o.y += p.vy * dt;
      p.o.rotation += p.vr * dt;
      if (p.fade) p.o.alpha = Math.min(1, (p.life / p.max) * 2.5);
    }
  }
}
