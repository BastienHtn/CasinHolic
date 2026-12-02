import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cropMedallion } from './avatar-crop.ts';
import { DREAM_TEAM_PREFIX, dreamTeamName, isDreamTeamFile } from '../shared/avatars.ts';

/** Dossier où déposer les avatars « Dream Team » (JPEG ronds ou carrés). */
export const DREAM_TEAM_DIR = resolve(import.meta.dirname, '../avatars/dream-team');
/** Vignettes prêtes à servir (générées au build par `npm run build`, sinon à la première demande). */
const THUMB_DIR = resolve(import.meta.dirname, '../dist/avatar-cache');
/** Taille des vignettes : la plus grande pastille fait ~130 px, 256 px reste net sur écran haute densité. */
const THUMB_SIZE = 256;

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

const thumbPath = (file: string) => resolve(THUMB_DIR, file.replace(/\.[^.]+$/, '') + `.${THUMB_SIZE}.jpg`);

/** Vignette sur disque si elle est plus récente que l'image source. */
function readThumb(file: string, mtime: number) {
  try {
    const p = thumbPath(file);
    if (statSync(p).mtimeMs >= mtime) return readFileSync(p);
  } catch {}
  return null;
}

async function makeThumb(file: string) {
  const buf = await cropMedallion(resolve(DREAM_TEAM_DIR, file), THUMB_SIZE);
  try {
    mkdirSync(THUMB_DIR, { recursive: true });
    writeFileSync(thumbPath(file), buf);
  } catch {}
  return buf;
}

/** Image recadrée sur son médaillon et allégée, en mémoire tant que le fichier source ne change pas. */
const crops = new Map<string, { mtime: number; buf: Promise<Buffer> }>();
export function dreamTeamImage(file: string): Promise<Buffer> | null {
  if (!dreamTeamFiles().includes(file)) return null;
  let mtime = 0;
  try {
    mtime = statSync(resolve(DREAM_TEAM_DIR, file)).mtimeMs;
  } catch {
    return null;
  }
  const c = crops.get(file);
  if (c && c.mtime === mtime) return c.buf;
  const disk = readThumb(file, mtime);
  const buf = disk ? Promise.resolve(disk) : makeThumb(file);
  buf.catch(() => crops.delete(file));
  crops.set(file, { mtime, buf });
  return buf;
}

/** Prépare toutes les vignettes une par une (au build, et au démarrage pour celles qui manqueraient). */
export async function warmDreamTeam(log = false) {
  for (const f of dreamTeamFiles()) {
    const t = Date.now();
    try {
      const b = await dreamTeamImage(f);
      if (log && b) console.log(`  ${f} → ${(b.length / 1024).toFixed(0)} Ko (${Date.now() - t} ms)`);
    } catch (e) {
      console.warn(`avatar ${f} :`, e);
    }
  }
}
