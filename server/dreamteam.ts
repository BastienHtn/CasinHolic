import { readdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { cropMedallion } from './avatar-crop.ts';
import { DREAM_TEAM_PREFIX, dreamTeamName, isDreamTeamFile } from '../shared/avatars.ts';

/** Dossier où déposer les avatars « Dream Team » (JPEG ronds ou carrés). */
export const DREAM_TEAM_DIR = resolve(import.meta.dirname, '../avatars/dream-team');

let cache: { at: number; files: string[] } = { at: 0, files: [] };
/** Fichiers présents (relu au plus toutes les 10 s : on peut ajouter des images sans redémarrer). */
export function dreamTeamFiles() {
  if (Date.now() - cache.at > 10_000) {
    let files: string[] = [];
    try {
      files = readdirSync(DREAM_TEAM_DIR).filter(isDreamTeamFile).sort((a, b) => a.localeCompare(b, 'fr'));
    } catch {}
    cache = { at: Date.now(), files };
  }
  return cache.files;
}

export function dreamTeamList() {
  return dreamTeamFiles().map((f) => ({ id: DREAM_TEAM_PREFIX + f, name: dreamTeamName(f) }));
}

export function isDreamTeamAvatar(a: string) {
  return a.startsWith(DREAM_TEAM_PREFIX) && dreamTeamFiles().includes(a.slice(DREAM_TEAM_PREFIX.length));
}

/** Image recadrée sur son médaillon et allégée (384 px), mise en cache tant que le fichier ne change pas. */
const crops = new Map<string, { mtime: number; buf: Promise<Buffer> }>();
export function dreamTeamImage(file: string): Promise<Buffer> | null {
  if (!dreamTeamFiles().includes(file)) return null;
  const path = resolve(DREAM_TEAM_DIR, file);
  let mtime = 0;
  try {
    mtime = statSync(path).mtimeMs;
  } catch {
    return null;
  }
  const c = crops.get(file);
  if (c && c.mtime === mtime) return c.buf;
  const buf = cropMedallion(path);
  buf.catch(() => crops.delete(file));
  crops.set(file, { mtime, buf });
  return buf;
}
