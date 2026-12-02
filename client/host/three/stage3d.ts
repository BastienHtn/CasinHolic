import * as THREE from 'three';
import { H, W } from '../scenes/base.ts';

/** Zone de l'écran virtuel 1600×900 où une scène 3D est dessinée. */
export interface Region { x: number; y: number; w: number; h: number }

/** Ce qu'une scène 3D expose au moteur. */
export interface View3D {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  region: Region;
  /** true = canvas 3D au-dessus du canvas Pixi (Pixi reste dessous, le HUD HTML reste au-dessus). */
  above?: boolean;
}

/**
 * Un seul WebGLRenderer partagé, posé sous (ou sur) le canvas Pixi.
 * Il suit le même letterbox que la scène 2D : (ox, oy) + échelle s.
 */
export class Stage3D {
  renderer: THREE.WebGLRenderer;
  el: HTMLElement;
  ox = 0;
  oy = 0;
  s = 1;
  wpx = 1;
  hpx = 1;
  /** eco = petit GPU (Google TV…) : ni anticrénelage ni ombres portées. */
  constructor(host: HTMLElement, eco = false) {
    this.el = host;
    this.renderer = new THREE.WebGLRenderer({ antialias: !eco, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(1.75, window.devicePixelRatio));
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.shadowMap.enabled = !eco;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.setScissorTest(true);
    host.appendChild(this.renderer.domElement);
  }

  /** Taille du conteneur + letterbox (mêmes valeurs que pour le monde Pixi). */
  layout(wpx: number, hpx: number, ox: number, oy: number, s: number, pixelRatio?: number) {
    if (pixelRatio && Math.abs(pixelRatio - this.renderer.getPixelRatio()) > 1e-3) this.renderer.setPixelRatio(pixelRatio);
    this.wpx = wpx;
    this.hpx = hpx;
    this.ox = ox;
    this.oy = oy;
    this.s = s;
    this.renderer.setSize(wpx, hpx, true);
  }

  render(view: View3D | null) {
    this.el.classList.toggle('above', !!view?.above);
    this.renderer.setScissor(0, 0, this.wpx, this.hpx);
    this.renderer.clear();
    if (!view) return;
    const r = view.region;
    const x = this.ox + r.x * this.s;
    const w = r.w * this.s;
    const h = r.h * this.s;
    const y = this.hpx - (this.oy + (r.y + r.h) * this.s);
    this.renderer.setViewport(x, y, w, h);
    this.renderer.setScissor(x, y, w, h);
    const aspect = r.w / r.h;
    if (Math.abs(view.camera.aspect - aspect) > 1e-4) {
      view.camera.aspect = aspect;
      view.camera.updateProjectionMatrix();
    }
    this.renderer.render(view.scene, view.camera);
  }

  /** Projette un point 3D en coordonnées de l'écran virtuel 1600×900. */
  static project(view: View3D, p: THREE.Vector3) {
    const v = p.clone().project(view.camera);
    const r = view.region;
    return { x: r.x + ((v.x + 1) / 2) * r.w, y: r.y + ((1 - v.y) / 2) * r.h };
  }
}

export function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

export const VIRTUAL = { W, H };
