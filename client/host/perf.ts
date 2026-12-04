// Performances sur petits appareils (Google TV, boîtiers Android) :
//  - détection de la puce graphique (pour choisir d'office le profil « TV légère ») ;
//  - résolution 3D adaptative : on baisse la définition calculée quand les images/s chutent, on la remonte s'il y a de la marge ;
//  - compteur de diagnostic (?diag, ou ↑ ↑ ↓ ↓ à la télécommande) pour mesurer sur l'appareil réel.

export type GpuInfo = { renderer: string; webgl: 0 | 1 | 2; weak: boolean };

/** Puces graphiques d'entrée de gamme courantes dans les TV et boîtiers (Mali anciens ou « MP2 », PowerVR, Adreno 3xx-5xx…). */
const WEAK_GPU = /Mali-(?:[234]\d\d|T[678]\d\d|G31|G51|G52)|PowerVR|SGX|Adreno[^0-9]{0,8}[345]\d\d|VideoCore|Vivante|GC\d{3,4}/i;

let gpuCache: GpuInfo | null = null;
export function gpuInfo(): GpuInfo {
  if (gpuCache) return gpuCache;
  let renderer = '?';
  let webgl: 0 | 1 | 2 = 0;
  try {
    const c = document.createElement('canvas');
    const gl = (c.getContext('webgl2') as WebGLRenderingContext | null) ?? c.getContext('webgl');
    if (gl) {
      webgl = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext ? 2 : 1;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      renderer = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch {}
  const mem = (navigator as any).deviceMemory as number | undefined;
  const cores = navigator.hardwareConcurrency || 8;
  const weak = WEAK_GPU.test(renderer) || webgl === 0 || (mem !== undefined && mem <= 2 && cores <= 4);
  return (gpuCache = { renderer, webgl, weak });
}

/**
 * Résolution adaptative : `scale` (1 = résolution prévue) descend par paliers quand les images/s restent sous la cible,
 * remonte doucement quand il y a de la marge. Mesure par fenêtres de 2 s, seulement pendant qu'une scène 3D est affichée.
 */
export class AutoRes {
  scale = 1;
  fps = 0;
  private acc = 0;
  private frames = 0;
  private good = 0;
  private noRaiseUntil = 0;
  /** dernière baisse : FPS et échelle d'avant, pour vérifier qu'elle a servi à quelque chose */
  private lastDrop: { fps: number; scale: number } | null = null;
  /** baisser n'aide pas sur cet appareil (goulet ailleurs que dans les pixels 3D) : on ne pixelise plus pour rien */
  private noLowerUntil = 0;
  constructor(private targetFps: number, private floor: number) {}

  /** Renvoie true si l'échelle a changé (il faut alors refaire la mise en page du rendu). */
  feed(dtMs: number, active: boolean): boolean {
    if (!active || dtMs > 500) {
      // hors 3D (ou onglet en pause) : on repart sur une mesure propre
      this.acc = this.frames = 0;
      if (!active) this.fps = 0;
      return false;
    }
    this.acc += dtMs;
    this.frames++;
    if (this.acc < 2000) return false;
    const fps = (this.frames * 1000) / this.acc;
    this.fps = fps;
    this.acc = this.frames = 0;
    const now = performance.now();
    if (this.lastDrop) {
      const drop = this.lastDrop;
      this.lastDrop = null;
      if (fps < drop.fps * 1.08) {
        // moins de 8 % de gain : on rend la résolution et on n'y touche plus pendant 2 minutes
        this.scale = drop.scale;
        this.noLowerUntil = now + 120000;
        return true;
      }
    }
    if (fps < this.targetFps * 0.85 && this.scale > this.floor && now > this.noLowerUntil) {
      this.lastDrop = { fps, scale: this.scale };
      // trop lent : on baisse franchement, et on évite de remonter tout de suite (pas de yoyo)
      this.scale = Math.max(this.floor, this.scale * 0.82);
      this.good = 0;
      this.noRaiseUntil = now + 20000;
      return true;
    }
    if (fps >= this.targetFps * 0.96) {
      if (++this.good >= 3 && this.scale < 1 && now > this.noRaiseUntil) {
        this.scale = Math.min(1, this.scale * 1.1);
        this.good = 0;
        return true;
      }
    } else this.good = 0;
    return false;
  }
}

// ---------------------------------------------------------------- compteur de diagnostic
const DIAG_KEY = 'casinholic-diag';

export type Experiment = { name: string; on?: () => void; off?: () => void };

/**
 * Affiche un petit panneau de mesures. `info` est appelée deux fois par seconde.
 * `experiments` : quand le panneau est affiché, ← / → coupent tour à tour une partie du rendu (fond, 2D, 3D…)
 * pour voir sur l'appareil ce qui coûte vraiment des images/s.
 */
export function setupDiag(info: () => Record<string, string | number>, experiments: Experiment[] = []) {
  let exp = 0;
  const setExp = (i: number) => {
    experiments[exp]?.off?.();
    exp = experiments.length ? (i + experiments.length) % experiments.length : 0;
    experiments[exp]?.on?.();
  };
  let el: HTMLDivElement | null = null;
  let timer = 0;
  let raf = 0;
  // images/s réellement affichées par le navigateur (indépendant de la boucle de jeu)
  let n = 0, worst = 0, last = performance.now(), fps = 0, worstShown = 0, t0 = last;
  const loop = (t: number) => {
    worst = Math.max(worst, t - last);
    last = t;
    n++;
    if (t - t0 >= 1000) {
      fps = (n * 1000) / (t - t0);
      worstShown = worst;
      n = 0;
      worst = 0;
      t0 = t;
    }
    raf = requestAnimationFrame(loop);
  };
  const show = (on: boolean) => {
    localStorage.setItem(DIAG_KEY, on ? '1' : '0');
    if (on && !el) {
      el = document.createElement('div');
      el.style.cssText =
        'position:fixed;left:8px;bottom:8px;z-index:99999;pointer-events:none;background:rgba(0,0,0,.78);color:#9f9;' +
        'font:12px/1.35 ui-monospace,Consolas,monospace;padding:8px 10px;border-radius:8px;white-space:pre;max-width:60vw;overflow:hidden';
      document.body.appendChild(el);
      last = t0 = performance.now();
      raf = requestAnimationFrame(loop);
      const upd = () => {
        const lines = [`FPS écran  ${fps.toFixed(1)}  (pire image ${worstShown.toFixed(0)} ms)`];
        if (experiments.length) lines.push(`Expérience ← ${exp + 1}/${experiments.length} ${experiments[exp].name} →`);
        try {
          for (const [k, v] of Object.entries(info())) lines.push(`${k.padEnd(10)} ${v}`);
        } catch (e) {
          lines.push(`(mesure impossible : ${(e as Error)?.message ?? e})`);
        }
        el!.textContent = lines.join('\n');
      };
      upd();
      timer = window.setInterval(upd, 500);
    } else if (!on && el) {
      setExp(0); // on remet tout en place en masquant le panneau
      el.remove();
      el = null;
      clearInterval(timer);
      cancelAnimationFrame(raf);
    }
  };
  const qs = new URLSearchParams(location.search);
  show(qs.has('diag') ? qs.get('diag') !== '0' : localStorage.getItem(DIAG_KEY) === '1');
  // télécommande : ↑ ↑ ↓ ↓ (en moins de 3 s) affiche / masque le compteur
  const seq = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown'];
  let keys: { k: string; t: number }[] = [];
  window.addEventListener('keydown', (e) => {
    const now = performance.now();
    keys = [...keys.filter((x) => now - x.t < 3000), { k: e.key, t: now }].slice(-4);
    if (keys.length === 4 && keys.every((x, i) => x.k === seq[i])) {
      keys = [];
      show(!el);
    } else if (el && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) setExp(exp + (e.key === 'ArrowRight' ? 1 : -1));
  });
}
