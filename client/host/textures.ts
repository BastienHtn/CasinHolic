// Textures du décor (cuir des encarts, feutre et symboles du tapis) : ce sont des SVG à filtres (bruit, éclairage).
// Chrome les recalcule à chaque fois qu'une zone de l'écran qui les contient est redessinée — sur une petite TV
// (Google TV HD), ça suffisait à faire tomber l'écran des règles à 3-4 images/s.
// Ici on les dessine UNE fois dans une image bitmap au démarrage, puis la page ne fait plus que la recopier.

const VARS = ['--leather', '--tex-felt', '--tex-suits'];
const original = new Map<string, string>();
const baked = new Map<string, string>();

async function rasterize(cssValue: string): Promise<string | null> {
  const m = cssValue.trim().match(/^url\(\s*(["']?)(.*)\1\s*\)$/s);
  if (!m) return null;
  const img = new Image();
  img.src = m[2];
  await img.decode();
  const w = img.naturalWidth || 256;
  const h = img.naturalHeight || 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.getContext('2d')!.drawImage(img, 0, 0, w, h);
  const blob = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/png'));
  return blob ? `url("${URL.createObjectURL(blob)}")` : null;
}

/** Remplace les textures SVG par leur version bitmap (même taille de tuile, même rendu). */
export async function bakeTextures() {
  const root = document.documentElement;
  const cs = getComputedStyle(root);
  await Promise.all(
    VARS.map(async (v) => {
      const val = cs.getPropertyValue(v);
      if (!val) return;
      original.set(v, val);
      try {
        const url = await rasterize(val);
        if (!url) return;
        baked.set(v, url);
        root.style.setProperty(v, url);
      } catch (e) {
        console.warn('texture non convertie', v, e);
      }
    }),
  );
}

/** Pour le compteur de diagnostic : 'bitmap' (converties), 'svg' (d'origine) ou 'aucune'. */
export function setTextureMode(mode: 'bitmap' | 'svg' | 'aucune') {
  const root = document.documentElement;
  for (const v of VARS) {
    if (mode === 'aucune') root.style.setProperty(v, 'none');
    else if (mode === 'bitmap' && baked.has(v)) root.style.setProperty(v, baked.get(v)!);
    else root.style.removeProperty(v);
  }
}
export const texturesBaked = () => baked.size;
