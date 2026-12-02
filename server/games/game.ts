import type { GameId } from '../../shared/game-data.ts';
import type { Player, Room } from '../room.ts';

export interface Game {
  id: GameId;
  start(): void;
  /** Renvoyer false pour ne pas diffuser l'état (actions très fréquentes). */
  action(p: Player, type: string, data: any): void | boolean;
  hostView(): any;
  playerView(p: Player): any;
  onDisconnect?(p: Player): void;
}

export const clampInt = (v: any, min: number, max: number) => Math.max(min, Math.min(max, Math.round(Number(v) || 0)));

export type { Player, Room };
