import sharp from 'sharp';

const N = 512; // taille d'analyse
/**
 * Trouve le médaillon rond d'une image (cercle sur fond uni : noir, blanc…) et recadre dessus,
 * pour que le bord du cercle tombe pile sur le masque rond de l'avatar.
 * Renvoie un JPEG carré de `size` px.
 */
export async function cropMedallion(input: Buffer | string, size = 384) {
  const img = sharp(input).rotate();
  const meta = await img.metadata();
  const W0 = meta.autoOrient?.width ?? meta.width ?? N;
  const H0 = meta.autoOrient?.height ?? meta.height ?? N;
  const { data, info } = await img.clone().resize(N, N, { fit: 'fill' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const C = info.channels;
  const px = (x: number, y: number) => {
    const i = (Math.round(y) * N + Math.round(x)) * C;
    return [data[i], data[i + 1], data[i + 2]];
  };
  // couleur du fond : moyenne des 4 coins
  const corners = [px(3, 3), px(N - 4, 3), px(3, N - 4), px(N - 4, N - 4)];
  const bg = [0, 1, 2].map((k) => corners.reduce((a, c) => a + c[k], 0) / 4);
  const uniform = corners.every((c) => c.every((v, k) => Math.abs(v - bg[k]) < 40)) || corners.every((c) => Math.max(...c) - Math.min(...c) <= 12 && (c[0] + c[1] + c[2]) / 3 >= 150);
  // fond « damier de transparence » (PNG transparent exporté en JPEG) : cases grises et blanches neutres
  const sat = (p: number[]) => Math.max(...p) - Math.min(...p);
  const lum = (p: number[]) => (p[0] + p[1] + p[2]) / 3;
  const checker = corners.every((c) => sat(c) <= 12 && lum(c) >= 150);
  const minLum = Math.min(...corners.map(lum));
  const differs = (x: number, y: number) => {
    const p = px(x, y);
    if (checker) return !(sat(p) <= 14 && lum(p) >= minLum - 25);
    return Math.abs(p[0] - bg[0]) + Math.abs(p[1] - bg[1]) + Math.abs(p[2] - bg[2]) > 90;
  };
  let cx = N / 2, cy = N / 2, r = N / 2;
  if (uniform) {
    // 1) centre : boîte englobante des lignes / colonnes nettement « hors fond »
    const rows = new Array(N).fill(0), cols = new Array(N).fill(0);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (differs(x, y)) { rows[y]++; cols[x]++; }
    const min = N * 0.04;
    const first = (a: number[]) => a.findIndex((n) => n >= min);
    const last = (a: number[]) => a.length - 1 - [...a].reverse().findIndex((n) => n >= min);
    const [t, b, l, rr] = [first(rows), last(rows), first(cols), last(cols)];
    if (t >= 0 && l >= 0) {
      cx = (l + rr + 1) / 2;
      cy = (t + b + 1) / 2;
      // 2) rayon : sur 72 rayons, dernier point hors fond en venant de l'extérieur ; médiane (robuste)
      const radii: number[] = [];
      for (let k = 0; k < 72; k++) {
        const a = (k / 72) * Math.PI * 2;
        const dx = Math.cos(a), dy = Math.sin(a);
        let d = N;
        // distance max avant de sortir de l'image
        const maxD = Math.min(dx > 0 ? (N - 1 - cx) / dx : dx < 0 ? -cx / dx : Infinity, dy > 0 ? (N - 1 - cy) / dy : dy < 0 ? -cy / dy : Infinity);
        d = Math.floor(maxD);
        while (d > 0 && !differs(cx + dx * d, cy + dy * d)) d--;
        radii.push(d + 0.5);
      }
      radii.sort((a, b) => a - b);
      r = radii[Math.floor(radii.length / 2)];
    }
  }
  // léger rognage : le liseré anticrénelé (mi-fond, mi-cercle) disparaît sous le masque
  r = Math.min(r * 0.985, cx, cy, N - cx, N - cy);
  const sx = W0 / N, sy = H0 / N;
  const left = Math.max(0, Math.round((cx - r) * sx));
  const top = Math.max(0, Math.round((cy - r) * sy));
  const side = Math.min(Math.round(2 * r * sx), W0 - left, H0 - top);
  return sharp(input)
    .rotate()
    .extract({ left, top, width: side, height: side })
    .resize(size, size)
    .jpeg({ quality: 78, mozjpeg: true, progressive: true })
    .toBuffer();
}
