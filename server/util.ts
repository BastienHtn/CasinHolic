import { randomInt, randomBytes } from 'node:crypto';

/** Flottant aléatoire cryptographique dans [0, 1). */
export const rand = () => randomBytes(6).readUIntBE(0, 6) / 2 ** 48;
export const randInt = (n: number) => randomInt(n);
export const pick = <T>(arr: readonly T[]): T => arr[randInt(arr.length)];
export function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
export function weighted<T>(items: readonly T[], weight: (t: T) => number): T {
  const total = items.reduce((s, t) => s + weight(t), 0);
  let r = rand() * total;
  for (const t of items) {
    r -= weight(t);
    if (r < 0) return t;
  }
  return items[items.length - 1];
}
export const token = () => randomBytes(12).toString('hex');
