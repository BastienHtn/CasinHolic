import * as THREE from 'three';
import type { Region, View3D } from './stage3d.ts';

/** Matériau low-poly : facettes visibles, un peu de brillance. */
export function mat(color: THREE.ColorRepresentation, o: Partial<THREE.MeshStandardMaterialParameters> = {}) {
  return new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.65, metalness: 0.05, ...o });
}
export const gold = () => mat(0xe8c56a, { metalness: 0.75, roughness: 0.3, emissive: 0x3a2500, emissiveIntensity: 0.35 });

export function mesh(geo: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], shadows = true) {
  const x = new THREE.Mesh(geo, m);
  x.castShadow = shadows;
  x.receiveShadow = shadows;
  return x;
}

/** Texture dessinée au canvas 2D (étiquettes, numéros, symboles). */
export function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Ambiance de salle de jeu : lumière chaude, ombres douces, petit contre-jour rubis. */
export function casinoLights(scene: THREE.Scene, opts: { target?: THREE.Vector3; size?: number; key?: THREE.Vector3 } = {}) {
  const size = opts.size ?? 6;
  scene.add(new THREE.HemisphereLight(0xfff1d6, 0x1a0a10, 1.1));
  const key = new THREE.DirectionalLight(0xffe4b0, 2.4);
  key.position.copy(opts.key ?? new THREE.Vector3(3, 8, 5));
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -size;
  key.shadow.camera.right = size;
  key.shadow.camera.top = size;
  key.shadow.camera.bottom = -size;
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 40;
  key.shadow.bias = -0.0008;
  if (opts.target) key.target.position.copy(opts.target);
  scene.add(key, key.target);
  const rim = new THREE.DirectionalLight(0xe0354f, 1.1);
  rim.position.set(-6, 3, -6);
  scene.add(rim);
  return key;
}

export function makeView(region: Region, fov = 35, above = false): View3D {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(fov, region.w / region.h, 0.1, 200);
  return { scene, camera, region, above };
}

/** Libère GPU : géométries, matériaux et textures de tout l'arbre. */
export function disposeTree(root: THREE.Object3D) {
  const mats = new Set<THREE.Material>();
  root.traverse((o: any) => {
    o.geometry?.dispose?.();
    const m = o.material;
    if (Array.isArray(m)) m.forEach((x) => mats.add(x));
    else if (m) mats.add(m);
  });
  for (const m of mats) {
    for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose();
    m.dispose();
  }
}

/** Petits éclats low-poly (confettis, poussière, étincelles) gérés à la main. */
export class Shards {
  group = new THREE.Group();
  items: { m: THREE.Mesh; v: THREE.Vector3; spin: THREE.Vector3; life: number; max: number; g: number }[] = [];
  geo = new THREE.TetrahedronGeometry(0.06, 0);
  mats = new Map<string, THREE.Material>();

  private matFor(c: string, glow: boolean) {
    const k = c + glow;
    if (!this.mats.has(k)) this.mats.set(k, glow ? new THREE.MeshBasicMaterial({ color: c, transparent: true }) : mat(c, { transparent: true }));
    return this.mats.get(k)!;
  }

  burst(at: THREE.Vector3, o: { count?: number; colors?: string[]; speed?: [number, number]; up?: number; spread?: number; gravity?: number; life?: [number, number]; size?: number; glow?: boolean } = {}) {
    const colors = o.colors ?? ['#e8c56a', '#e0354f', '#ffffff', '#2ee88a', '#ff9f1c'];
    const [s0, s1] = o.speed ?? [2, 6];
    const [l0, l1] = o.life ?? [0.8, 1.6];
    for (let i = 0; i < (o.count ?? 40); i++) {
      const m = new THREE.Mesh(this.geo, this.matFor(colors[i % colors.length], !!o.glow));
      m.position.copy(at);
      m.scale.setScalar((o.size ?? 1) * (0.6 + Math.random() * 0.9));
      const a = Math.random() * Math.PI * 2;
      const sp = s0 + Math.random() * (s1 - s0);
      const spread = o.spread ?? 1;
      const v = new THREE.Vector3(Math.cos(a) * spread, (o.up ?? 1) + Math.random() * 0.5, Math.sin(a) * spread).normalize().multiplyScalar(sp);
      const life = l0 + Math.random() * (l1 - l0);
      this.items.push({ m, v, spin: new THREE.Vector3(Math.random() * 10, Math.random() * 10, Math.random() * 10), life, max: life, g: o.gravity ?? 9 });
      this.group.add(m);
    }
  }

  update(dt: number) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const p = this.items[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.group.remove(p.m);
        this.items.splice(i, 1);
        continue;
      }
      p.v.y -= p.g * dt;
      p.v.multiplyScalar(1 - dt * 0.6);
      p.m.position.addScaledVector(p.v, dt);
      p.m.rotation.x += p.spin.x * dt;
      p.m.rotation.y += p.spin.y * dt;
      const k = Math.min(1, p.life / (p.max * 0.4));
      p.m.scale.setScalar(Math.max(0.01, p.m.scale.x * (0.98 + 0.02 * k)));
    }
  }

  dispose() {
    this.geo.dispose();
    this.mats.forEach((m) => m.dispose());
  }
}

/** Sol de feutrine avec liseré, pour poser les objets. */
export function feltFloor(size = 30, color = 0x0b4a2c) {
  const tex = canvasTexture(512, 512, (g) => {
    g.fillStyle = '#' + new THREE.Color(color).getHexString();
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 3000; i++) {
      g.fillStyle = `rgba(255,255,255,${Math.random() * 0.04})`;
      g.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
    }
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(size / 4, size / 4);
  const m = mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshStandardMaterial({ map: tex, roughness: 1 }), false);
  m.rotation.x = -Math.PI / 2;
  m.receiveShadow = true;
  return m;
}

/** Dessine un emoji ou un « 7 » de casino sur un canvas carré. */
export function drawGlyph(g: CanvasRenderingContext2D, glyph: string, size: number, opts: { seven?: boolean } = {}) {
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (opts.seven) {
    g.font = `${size * 0.82}px Righteous, Trebuchet MS, sans-serif`;
    g.lineWidth = size * 0.07;
    g.strokeStyle = '#ffe17a';
    g.strokeText('7', size / 2, size / 2 + size * 0.04);
    g.fillStyle = '#e0233f';
    g.fillText('7', size / 2, size / 2 + size * 0.04);
  } else {
    g.font = `${size * 0.66}px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
    g.fillText(glyph, size / 2, size / 2 + size * 0.05);
  }
}
