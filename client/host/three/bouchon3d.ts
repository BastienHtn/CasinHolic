import * as THREE from 'three';
import { BouchonScene } from '../scenes/bouchon.ts';
import type { Ctx } from '../scenes/base.ts';
import { canvasTexture, casinoLights, disposeTree, gold, makeView, mat, mesh, Shards } from './kit.ts';
import type { View3D } from './stage3d.ts';

const BX = 800; // mêmes repères que la scène 2D
const S2D = 0.85;
const PX = 1 / 128; // pixels écran 2D → unités 3D
const CORK_Y = 4.12;
const SEG = 12;

/**
 * Bouteille de champagne low-poly qui tremble de plus en plus fort.
 * La 2D garde la courbe, le multiplicateur, la mousse et le HUD ; on suit ses valeurs
 * (bottle.x, bottle.rotation, cork.position…) pour piloter la bouteille 3D.
 */
export class Bouchon3DScene extends BouchonScene {
  view3d: View3D;
  bottle3d = new THREE.Group();
  shake = new THREE.Group();
  cork3d = new THREE.Group();
  liquid: THREE.Mesh;
  shards = new Shards();
  popped = false;
  wob = 0;
  bob = 0;

  constructor(ctx: Ctx, hud: HTMLDivElement) {
    super(ctx, hud);
    // au-dessus de Pixi pour que la courbe passe derrière la bouteille (comme en 2D)
    this.view3d = makeView({ x: 480, y: 0, w: 640, h: 900 }, 30, true);
    const { scene, camera } = this.view3d;
    camera.position.set(0, 4.4, 14.4);
    camera.lookAt(0, 3.35, 0);
    casinoLights(scene, { size: 4, key: new THREE.Vector3(3, 7, 6), target: new THREE.Vector3(0, 2, 0) });
    const back = new THREE.PointLight(0xffd27a, 6, 8);
    back.position.set(-1.2, 2.5, -1.5);
    scene.add(back);

    // petit plateau doré
    const plate = mesh(new THREE.CylinderGeometry(1.25, 1.35, 0.14, 12), mat(0x2a0410, { roughness: 0.4 }));
    plate.position.y = -0.07;
    const plateRim = mesh(new THREE.TorusGeometry(1.3, 0.04, 4, 12), gold());
    plateRim.rotation.x = Math.PI / 2;
    scene.add(plate, plateRim);

    this.liquid = this.buildBottle();
    this.shake.add(this.bottle3d);
    scene.add(this.shake, this.shards.group);
  }

  // la 2D ne dessine plus la bouteille (ses conteneurs vides servent de « télécommande »)
  protected drawBottle() {}

  private buildBottle() {
    // Silhouette « carafe » de grande maison de champagne : base étroite, épaules larges et arrondies,
    // long col sous une capsule dorée, étiquette ovale. Tournée en 12 facettes (low-poly).
    const prof = [
      // corps presque droit qui s'élargit doucement jusqu'aux épaules hautes (forme « carafe » R de Ruinart),
      // épaules longues et galbées, col fin assez court, capsule bombée au sommet
      [0, 0.03], [0.62, 0], [0.675, 0.06], [0.69, 0.24], [0.7, 0.96], [0.713, 1.69], [0.705, 1.85], [0.675, 1.98],
      [0.62, 2.12], [0.57, 2.27], [0.5, 2.41], [0.424, 2.55], [0.36, 2.68], [0.3, 2.8], [0.25, 2.99], [0.232, 3.3], [0.23, 3.62],
      [0.24, 3.8], [0.262, 3.88], [0.262, 3.98], [0.2, 4.01],
    ];
    const v2 = (pts: number[][], k = 1, dr = 0) => pts.map(([r, y]) => new THREE.Vector2(r ? r * k + dr : 0, y));
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x1f5a30, flatShading: true, roughness: 0.12, metalness: 0, transparent: true, opacity: 0.74, clearcoat: 1, clearcoatRoughness: 0.1, emissive: 0x041a0a });
    const body = mesh(new THREE.LatheGeometry(v2(prof), SEG), glass);
    this.bottle3d.add(body);
    // champagne visible à travers le verre
    const lp = [[0, 0.1], [0.6, 0.1], [0.64, 0.5], [0.655, 1.7], [0.62, 1.98], [0.5, 2.28], [0, 2.28]];
    const liquid = new THREE.Mesh(new THREE.LatheGeometry(v2(lp), SEG), new THREE.MeshStandardMaterial({ color: 0xf5d266, emissive: 0x7a5800, emissiveIntensity: 0.65, flatShading: true, transparent: true, opacity: 0.5 }));
    this.bottle3d.add(liquid);
    // reflets verticaux
    for (const [x, h, y, o] of [[-0.44, 1.7, 1.05, 0.24], [-0.3, 1.1, 1.2, 0.1]] as const) {
      const hl = new THREE.Mesh(new THREE.PlaneGeometry(0.07, h), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: o, depthWrite: false }));
      hl.position.set(x, y, 0.62);
      hl.rotation.z = 0.04;
      this.bottle3d.add(hl);
    }
    // longue capsule dorée qui descend jusque sur les épaules
    const foilProf = prof.filter(([, y]) => y >= 2.8).map(([r, y]) => [r, y]);
    foilProf.unshift([0.31, 2.78]);
    const foil = mesh(new THREE.LatheGeometry(v2(foilProf, 1, 0.018), SEG), mat(0xd9b25a, { metalness: 0.85, roughness: 0.38, emissive: 0x2a1a00, emissiveIntensity: 0.4 }));
    this.bottle3d.add(foil);
    // plis de la capsule au sommet
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const fold = mesh(new THREE.BoxGeometry(0.03, 0.3, 0.05), gold());
      fold.position.set(Math.cos(a) * 0.262, 3.82, Math.sin(a) * 0.262);
      fold.rotation.y = -a;
      this.bottle3d.add(fold);
    }
    // bande sombre sous la capsule (millésime)
    const bandTex = canvasTexture(1024, 64, (g) => {
      g.fillStyle = '#1b1712';
      g.fillRect(0, 0, 1024, 64);
      g.fillStyle = '#d9b25a';
      g.font = 'bold 34px "Josefin Sans", sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('CASINHOLIC  ·  2026  ·  CASINHOLIC  ·  2026', 512, 34);
    });
    const band = mesh(new THREE.CylinderGeometry(0.315, 0.355, 0.13, SEG * 2, 1, true), new THREE.MeshStandardMaterial({ map: bandTex, roughness: 0.6, side: THREE.DoubleSide }));
    band.position.y = 2.715;
    this.bottle3d.add(band);
    // étiquette ovale crème à liseré doré
    const tex = canvasTexture(1024, 700, (g) => {
      g.clearRect(0, 0, 1024, 700);
      g.beginPath();
      g.ellipse(512, 350, 470, 320, 0, 0, Math.PI * 2);
      g.fillStyle = '#efe2c4';
      g.fill();
      g.lineWidth = 22;
      g.strokeStyle = '#c99a3e';
      g.stroke();
      g.beginPath();
      g.ellipse(512, 350, 430, 282, 0, 0, Math.PI * 2);
      g.lineWidth = 4;
      g.stroke();
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#c99a3e';
      g.font = '60px serif';
      g.fillText('♛', 512, 150);
      g.fillStyle = '#1b1712';
      g.font = 'bold 132px "Times New Roman", Georgia, serif';
      g.fillText('Casinholic', 512, 300);
      g.font = '64px "Times New Roman", Georgia, serif';
      g.fillText('CHAMPAGNE', 512, 410);
      g.font = '44px "Times New Roman", Georgia, serif';
      g.fillText('BRUT', 512, 480);
      g.font = '28px "Josefin Sans", sans-serif';
      g.fillStyle = '#7a5a1e';
      g.fillText('CUVÉE PRESSION · REIMS-SUR-SOIRÉE', 512, 560);
    });
    const label = mesh(new THREE.CylinderGeometry(0.712, 0.705, 0.95, SEG * 2, 1, true, -Math.PI * 0.4, Math.PI * 0.8), new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.5, roughness: 0.75, side: THREE.DoubleSide }));
    label.position.y = 0.72;
    this.bottle3d.add(label);
    // bouchon : liège + champignon + muselet
    const cork = mesh(new THREE.CylinderGeometry(0.2, 0.19, 0.32, 8), mat(0xc8955a));
    cork.position.y = 0.16;
    const capMush = mesh(new THREE.CylinderGeometry(0.26, 0.23, 0.18, 8), mat(0xd9a86c));
    capMush.position.y = 0.38;
    const plaque = mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.04, 8), gold());
    plaque.position.y = 0.49;
    this.cork3d.add(cork, capMush, plaque);
    const wire = mat(0xdddddd, { metalness: 0.9, roughness: 0.3 });
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + 0.4;
      const w = mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.5, 4), wire);
      w.position.set(Math.cos(a) * 0.23, 0.18, Math.sin(a) * 0.23);
      w.rotation.set(Math.sin(a) * -0.25, 0, Math.cos(a) * 0.25);
      this.cork3d.add(w);
    }
    this.cork3d.position.y = CORK_Y - 0.12;
    this.bottle3d.add(this.cork3d);
    this.bottle3d.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = true;
    });
    return liquid;
  }

  tick(dt: number) {
    super.tick(dt);
    // tremblement : on reprend celui de la 2D et on ajoute de la profondeur
    const dx = (this.bottle.x - BX) * PX;
    const intensity = this.phase === 'rising' ? Math.min(1, (this.m - 1) / 3) : 0;
    this.wob += dt * (20 + intensity * 40);
    this.shake.position.x = dx;
    this.shake.rotation.z = -this.bottle.rotation * 1.6;
    this.shake.rotation.x = Math.sin(this.wob * 1.3) * 0.06 * intensity;
    // pouces posés : la bouteille est secouée de haut en bas (plus fort quand le multiplicateur grimpe)
    const shaking = this.phase === 'rising' ? 0.07 + intensity * 0.13 : this.phase === 'ready' ? 0.04 : 0;
    this.bob += (shaking - this.bob) * Math.min(1, dt * 6);
    this.shake.position.y = Math.sin(this.t * (14 + intensity * 8)) * this.bob;
    // bouchon : la 2D le pousse vers le haut puis le fait sauter
    const cy = -(this.cork.y + 345) * S2D * PX;
    const cx = this.cork.x * S2D * PX;
    this.cork3d.position.set(cx, CORK_Y - 0.12 + cy, cx * 0.6);
    this.cork3d.rotation.z = -this.cork.rotation;
    this.cork3d.rotation.x = this.cork.rotation * 0.7;
    // le liquide « bouillonne » : légère pulsation
    this.liquid.scale.set(1, 1 + Math.sin(this.wob * 2) * 0.01 * intensity, 1);
    if (this.phase === 'crashed' && !this.popped) {
      this.popped = true;
      this.shards.burst(new THREE.Vector3(dx, 4.1, 0), { count: 90, colors: ['#fff6d5', '#ffffff', '#f5d76e'], speed: [3, 9], up: 3, spread: 0.7, gravity: 9, life: [1, 2], glow: true });
    }
    if (this.phase !== 'crashed') this.popped = false;
    this.shards.update(dt);
    void BX;
  }

  destroy() {
    super.destroy();
    disposeTree(this.view3d.scene);
    this.shards.dispose();
  }
}
