import { Container, Text, type TextStyleOptions } from 'pixi.js';
import { Particles } from '../particles.ts';
import { avatarHtml } from '../../../shared/avatars.ts';
import { sx } from '../../shared/soft.ts';
export { avatarHtml };

export const W = 1600;
export const H = 900;
export const TITLE_FONT = 'Righteous, Trebuchet MS, sans-serif';
export const TEXT_FONT = 'Josefin Sans, Segoe UI, system-ui, sans-serif';
export const EMOJI_FONT = 'Segoe UI Emoji, Apple Color Emoji, Noto Color Emoji, sans-serif';

export interface PublicPlayer { id: string; name: string; avatar: string; color: string; connected: boolean; toDrink: number; toGive: number; culSecToGive: number }
export interface Ctx {
  player(id: string): PublicPlayer | undefined;
}

export function txt(text: string, style: TextStyleOptions = {}) {
  const t = new Text({ text: sx(text), style: { fill: '#fdf6e3', fontFamily: TEXT_FONT, fontSize: 24, ...style } });
  t.anchor.set(0.5);
  return t;
}

export const ease = {
  outCubic: (x: number) => 1 - Math.pow(1 - x, 3),
  outQuart: (x: number) => 1 - Math.pow(1 - x, 4),
  outQuint: (x: number) => 1 - Math.pow(1 - x, 5),
  inOut: (x: number) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2),
  smooth: (x: number) => x * x * (3 - 2 * x),
};
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export abstract class Scene {
  root = new Container();
  fx = new Particles();

  constructor(public ctx: Ctx, public hud: HTMLDivElement) {}

  /** Appelé à chaque nouvel état reçu du serveur. */
  abstract update(state: any): void;
  /** Appelé à chaque frame. dt en secondes. */
  tick(_dt: number) {}

  playerTag(id: string) {
    const p = this.ctx.player(id);
    return p ? `<span style="color:${p.color};display:inline-flex;align-items:center;gap:6px">${avatarHtml(p.avatar, p.color, 26)} ${esc(p.name)}</span>` : '?';
  }

  destroy() {
    this.root.destroy({ children: true });
    this.hud.innerHTML = '';
  }
}
