import * as THREE from 'three';
import { ROLL } from '../../../shared/sicbo.ts';
import { CUP_H, DIE, LID_REST, SicBoScene, TABLE } from '../scenes/sicbo.ts';
import type { Ctx } from '../scenes/base.ts';
import { canvasTexture, casinoLights, disposeTree, gold, makeView, mat, mesh, Shards } from './kit.ts';
import type { View3D } from './stage3d.ts';

// repère table (pixels 2D) → monde 3D
const S = 0.01;
const OX = 460;
const OZ = 560;
const to3 = (x: number, y: number, h: number) => new THREE.Vector3((x - OX) * S, h * S, (y - OZ) * S);

/** Orientation de base qui met la face n vers le haut (faces : +x=2, -x=5, +y=1, -y=6, +z=3, -z=4). */
const BASE: Record<number, THREE.Quaternion> = {
  1: new THREE.Quaternion(),
  6: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI),
  2: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2),
  5: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 2),
  3: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2),
  4: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2),
};
const AXES = [new THREE.Vector3(1, 0, 0.3).normalize(), new THREE.Vector3(0.2, 0.4, 1).normalize(), new THREE.Vector3(1, 0.5, -0.6).normalize()];
const PIPS: Record<number, [number, number][]> = {
  1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
};

function faceTexture(n: number) {
  return canvasTexture(128, 128, (g) => {
    g.fillStyle = '#fbf5e6';
    g.fillRect(0, 0, 128, 128);
    g.strokeStyle = '#d9cfb5';
    g.lineWidth = 6;
    g.strokeRect(0, 0, 128, 128);
    const red = n === 1 || n === 4;
    for (const [x, y] of PIPS[n]) {
      g.fillStyle = red ? '#c8102e' : '#161616';
      g.beginPath();
      g.arc(64 + x * 32, 64 + y * 32, n === 1 ? 20 : 12, 0, Math.PI * 2);
      g.fill();
    }
  });
}

/** Sic Bo en 3D low-poly : la cinématique (gobelet, dés) vient de la scène 2D. */
export class SicBo3DScene extends SicBoScene {
  view3d: View3D;
  cup3 = new THREE.Group();
  lid3 = new THREE.Group();
  lidMat = gold();
  dice3: THREE.Mesh[] = [];
  rings: THREE.Mesh[] = [];
  shards = new Shards();
  tmpQ = new THREE.Quaternion();
  boom = false;

  constructor(ctx: Ctx, hud: HTMLDivElement) {
    super(ctx, hud);
    this.view3d = makeView({ x: 0, y: 130, w: 900, h: 770 }, 36);
    const { scene, camera } = this.view3d;
    camera.position.set(0, 8.6, 8.4);
    camera.lookAt(0, 0, 0.15);
    casinoLights(scene, { size: 5, key: new THREE.Vector3(2.5, 8, 4) });
    const spot = new THREE.SpotLight(0xfff0c8, 26, 16, 0.6, 0.6, 1.3);
    spot.position.set(0, 7, 1.5);
    spot.target.position.set(0, 0, 0.6);
    scene.add(spot, spot.target);
    this.buildTable(scene);
    this.buildCup(scene);
    const mats = [2, 5, 1, 6, 3, 4].map((n) => new THREE.MeshStandardMaterial({ map: faceTexture(n), roughness: 0.4 }));
    const geo = new THREE.BoxGeometry(DIE * S, DIE * S, DIE * S);
    for (let i = 0; i < 3; i++) {
      const m = mesh(geo, mats);
      this.dice3.push(m);
      scene.add(m);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.56, 24), new THREE.MeshBasicMaterial({ color: 0xffe17a, transparent: true, opacity: 0, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2;
      this.rings.push(ring);
      scene.add(ring);
    }
    scene.add(this.shards.group);
  }

  // la 2D ne dessine plus la table, le gobelet ni les dés
  protected drawTable() {}
  protected drawCup() {}
  protected draw2D() {}

  private buildTable(scene: THREE.Scene) {
    const w = TABLE.w * S;
    const d = TABLE.h * S;
    const cz = (TABLE.y + TABLE.h / 2 - OZ) * S;
    const felt = canvasTexture(1024, 868, (g) => {
      g.fillStyle = '#0b5a33';
      g.fillRect(0, 0, 1024, 868);
      for (let i = 0; i < 5000; i++) {
        g.fillStyle = `rgba(255,255,255,${Math.random() * 0.035})`;
        g.fillRect(Math.random() * 1024, Math.random() * 868, 2, 2);
      }
      g.strokeStyle = 'rgba(232,197,106,.7)';
      g.lineWidth = 5;
      g.strokeRect(22, 22, 980, 824);
      const cx = ((460 - TABLE.x) / TABLE.w) * 1024;
      const cy = ((620 - TABLE.y) / TABLE.h) * 868;
      g.strokeStyle = 'rgba(232,197,106,.4)';
      g.beginPath();
      g.arc(cx, cy, 200, 0, Math.PI * 2);
      g.stroke();
      g.fillStyle = 'rgba(0,0,0,.12)';
      g.beginPath();
      g.arc(cx, cy, 140, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(232,197,106,.4)';
      g.font = '64px Righteous, Trebuchet MS, sans-serif';
      g.textAlign = 'center';
      g.fillText('SIC BO', cx, 820);
      g.font = '30px Righteous, Trebuchet MS, sans-serif';
      g.fillText('大   ·   小', cx, 120);
    });
    const top = mesh(new THREE.BoxGeometry(w, 0.2, d), [mat(0x5a2a0f), mat(0x5a2a0f), new THREE.MeshStandardMaterial({ map: felt, roughness: 1 }), mat(0x3a1a08), mat(0x5a2a0f), mat(0x5a2a0f)]);
    top.position.set((TABLE.x + TABLE.w / 2 - OX) * S, -0.1, cz);
    scene.add(top);
    // rebord en bois arrondi (low-poly) + filet doré
    const wood = mat(0x6e3512, { roughness: 0.5 });
    const railGeo = (len: number) => new THREE.CylinderGeometry(0.14, 0.14, len, 6);
    const rails: [number, number, number, number, number][] = [
      [0, -d / 2, w, 0, Math.PI / 2],
      [0, d / 2, w, 0, Math.PI / 2],
      [-w / 2, 0, d, Math.PI / 2, 0],
      [w / 2, 0, d, Math.PI / 2, 0],
    ];
    for (const [x, z, len, rx, rz] of rails) {
      const r = mesh(railGeo(len + 0.28), wood);
      r.rotation.set(rx, 0, rz);
      r.position.set(top.position.x + x, 0.06, cz + z);
      scene.add(r);
    }
    const trim = mesh(new THREE.BoxGeometry(w - 0.1, 0.02, 0.03), gold(), false);
    trim.position.set(top.position.x, 0.005, cz - d / 2 + 0.2);
    scene.add(trim);
    // sol sombre autour
    const floor = mesh(new THREE.PlaneGeometry(40, 40), mat(0x14060a, { roughness: 1 }), false);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -1.2;
    floor.receiveShadow = true;
    scene.add(floor);
  }

  private buildCup(scene: THREE.Scene) {
    const H = CUP_H * S;
    // profil du gobelet (pied évasé, corps légèrement conique, lèvre)
    const prof = [
      [0, 0], [0.6, 0], [0.6, 0.05], [0.4, 0.18], [0.42, 0.3], [0.47, H - 0.1], [0.5, H - 0.04], [0.5, H], [0.44, H], [0.42, H - 0.06], [0.38, 0.34], [0, 0.34],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    const body = mesh(new THREE.LatheGeometry(prof, 14), gold());
    this.cup3.add(body);
    const band = mesh(new THREE.CylinderGeometry(0.49, 0.475, 0.36, 14, 1, true), mat(0xa3122e, { roughness: 0.45, side: THREE.DoubleSide }));
    band.position.y = H - 0.42;
    this.cup3.add(band);
    // étoiles dorées sur la bande
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const st = mesh(new THREE.OctahedronGeometry(0.06, 0), gold(), false);
      st.position.set(Math.cos(a) * 0.5, H - 0.42, Math.sin(a) * 0.5);
      this.cup3.add(st);
    }
    // couvercle en dôme + bouton rubis
    this.lidMat.transparent = true;
    const dome = [[0, 0.5], [0.22, 0.46], [0.38, 0.34], [0.5, 0.14], [0.54, 0], [0, 0]].map(([x, y]) => new THREE.Vector2(x, y));
    this.lid3.add(mesh(new THREE.LatheGeometry(dome, 14), this.lidMat));
    const knob = mesh(new THREE.IcosahedronGeometry(0.11, 0), mat(0xe0354f, { roughness: 0.3, emissive: 0x400010 }));
    knob.position.y = 0.58;
    this.lid3.add(knob);
    scene.add(this.cup3, this.lid3); // couvercle indépendant : il quitte le gobelet avant la bascule
  }

  tick(dt: number) {
    super.tick(dt);
    const t = this.rolling ? (performance.now() - this.rollStart) / 1000 : 0;
    const c = this.cup;
    this.cup3.position.copy(to3(c.x, c.y, c.h));
    this.cup3.rotation.set(0, 0, c.tilt);
    const H = CUP_H * S;
    // couvercle : posé sur la bouche du gobelet, ou soulevé tout droit puis posé sur le tapis à droite
    this.cup3.updateMatrixWorld();
    const att = this.cup3.localToWorld(new THREE.Vector3(0, H + c.lid * 0.75, 0));
    const rest = to3(LID_REST.x, LID_REST.y, 0);
    const u = c.lidLift < 0.5 ? 2 * c.lidLift * c.lidLift : 1 - Math.pow(-2 * c.lidLift + 2, 2) / 2;
    this.lid3.position.copy(att.lerp(rest, u));
    this.lid3.position.y += Math.sin(u * Math.PI) * 1.4;
    this.lid3.quaternion.copy(this.cup3.quaternion).slerp(new THREE.Quaternion(), u);
    this.lidMat.opacity = 1;
    this.dice.forEach((d, i) => {
      const m = this.dice3[i];
      m.visible = d.visible;
      m.position.copy(to3(d.x, d.y, d.h + DIE / 2));
      const face = this.rolling && t > ROLL.land - 0.4 ? this.final[i] : d.face;
      this.tmpQ.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -d.rot).multiply(BASE[face]);
      if (d.tumble > 0.001) this.tmpQ.multiply(new THREE.Quaternion().setFromAxisAngle(AXES[d.axis % 3], d.tumble));
      m.quaternion.copy(this.tmpQ);
      const ring = this.rings[i];
      ring.position.set(m.position.x, 0.012, m.position.z);
      const mm = ring.material as THREE.MeshBasicMaterial;
      mm.opacity = this.revealed ? 0.45 + Math.sin(this.t * 6) * 0.25 : 0;
    });
    this.glow.clear();
    if (this.revealed && !this.boom) {
      this.boom = true;
      for (const m of this.dice3) this.shards.burst(m.position.clone().add(new THREE.Vector3(0, 0.4, 0)), { count: 24, speed: [1, 3], gravity: 5, life: [0.6, 1.2], size: 1.2 });
    }
    if (!this.revealed) this.boom = false;
    this.shards.update(dt);
  }

  destroy() {
    super.destroy();
    disposeTree(this.view3d.scene);
    this.shards.dispose();
  }
}
