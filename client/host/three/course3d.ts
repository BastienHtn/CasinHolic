import * as THREE from 'three';
import { HORSES } from '../../../shared/game-data.ts';
import { CourseScene } from '../scenes/course.ts';
import type { Ctx } from '../scenes/base.ts';
import { canvasTexture, casinoLights, disposeTree, makeView, mat, mesh, Shards } from './kit.ts';
import { Stage3D, type View3D } from './stage3d.ts';

const LANE_W = 1.5;
const LEN = 44; // distance départ → arrivée (≈ 2,75 unités/s pour le gagnant : ça galope)
const X0 = 0;
const X1 = X0 + LEN;
const laneZ = (i: number) => -(HORSES.length - 1 - i) * LANE_W; // couloir 0 au fond, 5 devant
const COATS = [0x6b3a1e, 0x2a1c14, 0xc9a77a, 0x8b4513, 0xe8e0d0, 0x4a2a14];

/** Cheval + jockey low-poly, pattes articulées pour le galop. */
class Horse3D {
  g = new THREE.Group();
  body = new THREE.Group();
  legs: THREE.Group[] = [];
  neck = new THREE.Group();
  tail: THREE.Mesh;
  jockey = new THREE.Group();
  phase = Math.random() * 10;
  gait = Math.random() * 10; // phase du galop, intégrée image par image (pas de saut quand la vitesse change)
  s = 0; // vitesse lissée

  constructor(i: number) {
    const coat = mat(COATS[i % COATS.length]);
    const dark = mat(0x1a120c);
    const silk = mat(HORSES[i].color, { roughness: 0.4 });
    const torso = mesh(new THREE.BoxGeometry(1.1, 0.42, 0.38), coat);
    this.body.add(torso);
    const rump = mesh(new THREE.IcosahedronGeometry(0.25, 0), coat);
    rump.position.set(-0.45, 0.04, 0);
    rump.scale.set(1, 0.95, 0.85);
    const chest = mesh(new THREE.IcosahedronGeometry(0.24, 0), coat);
    chest.position.set(0.45, 0.02, 0);
    chest.scale.set(1, 0.95, 0.85);
    this.body.add(rump, chest);
    // encolure + tête
    const neck = mesh(new THREE.BoxGeometry(0.22, 0.55, 0.2), coat);
    neck.position.y = 0.25;
    this.neck.add(neck);
    const head = mesh(new THREE.BoxGeometry(0.42, 0.18, 0.17), coat);
    head.position.set(0.16, 0.52, 0);
    head.rotation.z = -0.5;
    this.neck.add(head);
    const mane = mesh(new THREE.BoxGeometry(0.06, 0.5, 0.06), dark);
    mane.position.set(-0.1, 0.28, 0);
    this.neck.add(mane);
    const ear = mesh(new THREE.ConeGeometry(0.04, 0.12, 4), coat);
    ear.position.set(0.02, 0.66, 0);
    this.neck.add(ear);
    this.neck.position.set(0.52, 0.12, 0);
    this.neck.rotation.z = -0.55;
    this.body.add(this.neck);
    // queue
    this.tail = mesh(new THREE.ConeGeometry(0.08, 0.55, 5), dark);
    this.tail.geometry.translate(0, -0.27, 0);
    this.tail.position.set(-0.65, 0.12, 0);
    this.tail.rotation.z = -0.9;
    this.body.add(this.tail);
    // pattes : pivot à la hanche
    const legGeo = new THREE.BoxGeometry(0.09, 0.62, 0.09);
    legGeo.translate(0, -0.31, 0);
    const hoofGeo = new THREE.BoxGeometry(0.12, 0.08, 0.11);
    for (const [x, z] of [[0.4, 0.11], [0.4, -0.11], [-0.42, 0.11], [-0.42, -0.11]]) {
      const pivot = new THREE.Group();
      pivot.position.set(x, -0.12, z);
      pivot.add(mesh(legGeo, coat));
      const hoof = mesh(hoofGeo, dark);
      hoof.position.y = -0.62;
      pivot.add(hoof);
      this.legs.push(pivot);
      this.body.add(pivot);
    }
    // selle + tapis de selle numéroté
    const pad = mesh(new THREE.BoxGeometry(0.42, 0.05, 0.42), silk);
    pad.position.set(0, 0.23, 0);
    this.body.add(pad);
    const num = canvasTexture(128, 128, (c) => {
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.arc(64, 64, 58, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#111';
      c.font = '84px Righteous, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(String(i + 1), 64, 70);
    });
    const bib = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.26), new THREE.MeshBasicMaterial({ map: num, transparent: true }));
    bib.position.set(0, 0.02, 0.196);
    this.body.add(bib);
    // jockey : casaque à la couleur du couloir
    const jt = mesh(new THREE.BoxGeometry(0.22, 0.3, 0.24), silk);
    jt.position.set(0.05, 0.18, 0);
    jt.rotation.z = -0.7;
    const jh = mesh(new THREE.IcosahedronGeometry(0.1, 0), mat(0xf1c9a0));
    jh.position.set(0.2, 0.33, 0);
    const cap = mesh(new THREE.SphereGeometry(0.105, 6, 3, 0, Math.PI * 2, 0, Math.PI / 2), silk);
    cap.position.copy(jh.position).add(new THREE.Vector3(0, 0.02, 0));
    const leg = mesh(new THREE.BoxGeometry(0.08, 0.22, 0.06), mat(0xf5f5f5));
    leg.position.set(-0.02, 0.03, 0.16);
    leg.rotation.z = 0.8;
    const leg2 = leg.clone();
    leg2.position.z = -0.16;
    this.jockey.add(jt, jh, cap, leg, leg2);
    this.jockey.position.y = 0.28;
    this.body.add(this.jockey);

    this.body.position.y = 0.86;
    this.g.add(this.body);
    this.g.traverse((o) => (o.castShadow = true));
  }

  /** speed : 0 = au repos, ~1 = plein galop. */
  animate(dt: number, speed: number) {
    // vitesse lissée + fréquence intégrée : les pattes ne « tremblent » plus quand la vitesse varie
    this.s += (Math.min(1.1, speed) - this.s) * Math.min(1, dt * 2.5);
    const s = this.s;
    this.gait += dt * (5 + s * 8);
    const w = this.gait;
    const amp = 0.06 + s * 0.5;
    const [fl, fr, bl, br] = this.legs;
    fl.rotation.z = Math.sin(w) * amp;
    fr.rotation.z = Math.sin(w + 0.5) * amp;
    bl.rotation.z = Math.sin(w + Math.PI) * amp;
    br.rotation.z = Math.sin(w + Math.PI + 0.5) * amp;
    this.body.position.y = 0.86 + Math.abs(Math.sin(w)) * 0.09 * s;
    this.body.rotation.z = Math.sin(w) * 0.06 * s;
    this.neck.rotation.z = -0.55 + Math.sin(w + 1) * 0.12 * s;
    this.tail.rotation.z = -0.9 - s * 0.5 + Math.sin(w * 0.7) * 0.15;
    this.jockey.position.y = 0.28 - Math.abs(Math.sin(w)) * 0.05 * s;
  }
}

/** Course en 3D : couloirs sur des plans successifs, caméra qui suit le peloton. */
export class Course3DScene extends CourseScene {
  view3d: View3D;
  h3: Horse3D[] = [];
  shards = new Shards();
  camX = X0 + 2.2;
  prev: number[] = HORSES.map(() => 0);
  spd: number[] = HORSES.map(() => 0);
  lane: THREE.Mesh[] = [];
  arrived = new Set<number>();
  fans: THREE.InstancedMesh | null = null;
  heads: THREE.InstancedMesh | null = null;
  seats: { x: number; y: number; z: number; ph: number; c: number }[] = [];
  private tmp = new THREE.Object3D();
  flags: THREE.Mesh[] = [];

  constructor(ctx: Ctx, hud: HTMLDivElement) {
    super(ctx, hud);
    // la 2D garde le HUD (cotes, parieurs, compte à rebours) ; on masque ses chevaux
    this.horses.forEach((h) => (h.visible = false));
    this.laneGlow.visible = false;
    this.fx.visible = false;

    this.view3d = makeView({ x: 0, y: 0, w: 1600, h: 900 }, 30);
    const { scene } = this.view3d;
    scene.fog = new THREE.Fog(0x0a1f14, 22, 48);
    const key = casinoLights(scene, { size: 16, key: new THREE.Vector3(6, 14, 8) });
    key.shadow.mapSize.set(2048, 1024);
    this.buildTrack(scene);
    HORSES.forEach((_, i) => {
      const h = new Horse3D(i);
      h.g.position.set(X0, 0, laneZ(i));
      this.h3.push(h);
      scene.add(h.g);
    });
    scene.add(this.shards.group);
    this.placeCamera(this.camX);
    this.alignHud();
  }

  protected drawTrack() {}

  private buildTrack(scene: THREE.Scene) {
    const width = HORSES.length * LANE_W;
    const zMid = laneZ(0) + (width - LANE_W) / 2;
    // herbe
    const grass = mesh(new THREE.PlaneGeometry(120, 60), mat(0x1f6b34, { roughness: 1 }), false);
    grass.rotation.x = -Math.PI / 2;
    grass.position.set(LEN / 2, -0.02, zMid);
    grass.receiveShadow = true;
    scene.add(grass);
    // piste en terre : un plan par couloir, teintes alternées
    for (let i = 0; i < HORSES.length; i++) {
      const m = mesh(new THREE.PlaneGeometry(LEN + 30, LANE_W - 0.04), mat(i % 2 ? 0xb97a3d : 0xc4864a, { roughness: 1 }), false);
      m.rotation.x = -Math.PI / 2;
      m.position.set(LEN / 2, 0, laneZ(i));
      m.receiveShadow = true;
      this.lane.push(m);
      scene.add(m);
    }
    // lignes blanches entre couloirs
    const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6 });
    for (let i = 0; i <= HORSES.length; i++) {
      const l = new THREE.Mesh(new THREE.PlaneGeometry(LEN + 30, 0.04), lineMat);
      l.rotation.x = -Math.PI / 2;
      l.position.set(LEN / 2, 0.005, laneZ(0) - LANE_W / 2 + i * LANE_W);
      scene.add(l);
    }
    // ligne d'arrivée en damier
    const chk = canvasTexture(64, 512, (g) => {
      for (let y = 0; y < 16; y++) for (let x = 0; x < 2; x++) {
        g.fillStyle = (x + y) % 2 ? '#111' : '#fff';
        g.fillRect(x * 32, y * 32, 32, 32);
      }
    });
    const fin = new THREE.Mesh(new THREE.PlaneGeometry(0.6, width), new THREE.MeshStandardMaterial({ map: chk }));
    fin.rotation.x = -Math.PI / 2;
    fin.position.set(X1, 0.01, zMid);
    fin.receiveShadow = true;
    scene.add(fin);
    const start = new THREE.Mesh(new THREE.PlaneGeometry(0.08, width), lineMat);
    start.rotation.x = -Math.PI / 2;
    start.position.set(X0 + 0.7, 0.01, zMid);
    scene.add(start);
    // poteau d'arrivée côté tribune (rien devant les chevaux pour ne pas les masquer)
    const post = mat(0xfdf6e3);
    const red = mat(0xc8102e);
    const zPost = laneZ(0) - LANE_W / 2 - 0.55;
    const p = mesh(new THREE.CylinderGeometry(0.09, 0.11, 2.4, 6), post);
    p.position.set(X1, 1.2, zPost);
    scene.add(p);
    const banner = canvasTexture(1024, 128, (g) => {
      g.fillStyle = '#8c1027';
      g.fillRect(0, 0, 1024, 128);
      g.strokeStyle = '#e8c56a';
      g.lineWidth = 8;
      g.strokeRect(6, 6, 1012, 116);
      g.fillStyle = '#f3d98d';
      g.font = '84px Limelight, Righteous, serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('ARRIVÉE', 512, 70);
    });
    const sign = mesh(new THREE.BoxGeometry(2.8, 0.7, 0.12), [red, red, red, red, new THREE.MeshStandardMaterial({ map: banner }), red] as any);
    sign.position.set(X1, 2.35, zPost);
    scene.add(sign);
    // lisses blanches (devant et derrière) avec poteaux
    const railMat = mat(0xf4f1e8);
    for (const z of [laneZ(0) - LANE_W / 2 - 0.25, laneZ(HORSES.length - 1) + LANE_W / 2 + 0.25]) {
      const rail = mesh(new THREE.BoxGeometry(LEN + 30, 0.08, 0.08), railMat);
      rail.position.set(LEN / 2, 0.75, z);
      scene.add(rail);
      for (let x = -14; x < LEN + 16; x += 2) {
        const p = mesh(new THREE.BoxGeometry(0.07, 0.75, 0.07), railMat);
        p.position.set(x, 0.37, z);
        scene.add(p);
      }
    }
    // tribune et public stylisé au fond (instancié : 2 appels de dessin pour toute la foule)
    const standMat = mat(0x5a0714);
    const zBack = laneZ(0) - LANE_W / 2 - 2.2;
    const colors = [0xe0354f, 0xe8c56a, 0xfdf6e3, 0x2ee88a, 0x5ab0ff, 0xc77dff, 0xff9f1c];
    const seats: { x: number; y: number; z: number; ph: number; c: number }[] = [];
    for (let row = 0; row < 3; row++) {
      const step = mesh(new THREE.BoxGeometry(LEN + 30, 0.5, 1), standMat);
      step.position.set(LEN / 2, 0.25 + row * 0.5, zBack - row * 1);
      scene.add(step);
      for (let x = -12; x < LEN + 14; x += 0.75) {
        if (Math.random() < 0.25) continue;
        seats.push({ x: x + Math.random() * 0.3, y: 0.5 + row * 0.5, z: zBack - row * 1, ph: Math.random() * 6, c: colors[Math.floor(Math.random() * colors.length)] });
      }
    }
    const bodyGeo = new THREE.BoxGeometry(0.3, 0.45, 0.25);
    bodyGeo.translate(0, 0.22, 0);
    const headGeo = new THREE.IcosahedronGeometry(0.13, 0);
    headGeo.translate(0, 0.58, 0);
    this.fans = new THREE.InstancedMesh(bodyGeo, mat(0xffffff), seats.length);
    this.heads = new THREE.InstancedMesh(headGeo, mat(0xe9b98f), seats.length);
    seats.forEach((st, k) => this.fans!.setColorAt(k, new THREE.Color(st.c)));
    this.seats = seats;
    scene.add(this.fans, this.heads);
    this.moveCrowd(0, false);
    // arbres low-poly derrière la tribune
    const leaf = mat(0x2f7d3c);
    const trunk = mat(0x5a3a1e);
    for (let x = -14; x < LEN + 18; x += 3 + Math.random() * 2) {
      const t = new THREE.Group();
      const tr = mesh(new THREE.CylinderGeometry(0.1, 0.14, 1, 5), trunk, false);
      tr.position.y = 0.5;
      const c = mesh(new THREE.ConeGeometry(0.9 + Math.random() * 0.4, 2.4, 6), leaf, false);
      c.position.y = 2;
      t.add(tr, c);
      t.position.set(x, 1.2, zBack - 4 - Math.random() * 2);
      scene.add(t);
    }
    // fanions au-dessus des lisses
    for (let x = -10; x < LEN + 14; x += 4) {
      const f = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.5, 3), new THREE.MeshStandardMaterial({ color: [0xe0354f, 0xe8c56a][(x / 4) & 1], flatShading: true }));
      f.rotation.z = Math.PI;
      f.position.set(x, 2.3, laneZ(0) - LANE_W / 2 - 0.25);
      this.flags.push(f);
      scene.add(f);
    }
  }

  /** Le public saute pendant la course. */
  private moveCrowd(t: number, excited: boolean) {
    if (!this.fans || !this.heads) return;
    const o = this.tmp;
    this.seats.forEach((st, k) => {
      o.position.set(st.x, st.y + Math.max(0, Math.sin(t * (excited ? 9 : 2) + st.ph)) * (excited ? 0.16 : 0.04), st.z);
      o.updateMatrix();
      this.fans!.setMatrixAt(k, o.matrix);
      this.heads!.setMatrixAt(k, o.matrix);
    });
    this.fans.instanceMatrix.needsUpdate = true;
    this.heads.instanceMatrix.needsUpdate = true;
  }

  private placeCamera(x: number) {
    const cam = this.view3d.camera;
    const zMid = laneZ(0) + ((HORSES.length - 1) * LANE_W) / 2;
    cam.position.set(x - 0.8, 10.5, zMid + 15.5);
    cam.lookAt(x, 0, zMid - 1.2);
    cam.updateMatrixWorld();
  }

  /** Recale les cartouches HTML des couloirs (cotes, parieurs) sur la hauteur projetée de chaque couloir. */
  private alignHud() {
    const divs = Array.from(this.hud.children).slice(0, HORSES.length) as HTMLElement[];
    HORSES.forEach((_, i) => {
      const d = divs[i];
      if (!d) return;
      const p = Stage3D.project(this.view3d, new THREE.Vector3(this.camX, 0.3, laneZ(i)));
      const q = Stage3D.project(this.view3d, new THREE.Vector3(this.camX, 0.3, laneZ(i) + LANE_W));
      const h = Math.max(56, Math.min(110, (q.y - p.y) * 0.9));
      d.style.top = `${Math.round(p.y - h / 2)}px`;
      d.style.height = `${h}px`;
    });
  }

  update(s: any) {
    super.update(s);
    const g = s.game;
    if (g.phase === 'bet') this.arrived.clear();
    // couloir du vainqueur illuminé
    const w = g.phase === 'result' && g.race ? g.race.order[0] : -1;
    this.lane.forEach((m, i) => {
      const mm = m.material as THREE.MeshStandardMaterial;
      mm.emissive.set(i === w ? 0xffc93d : 0x000000);
      mm.emissiveIntensity = i === w ? 0.55 : 0;
    });
    this.alignHud();
  }

  tick(dt: number) {
    super.tick(dt);
    const t = this.t;
    let lead = 0;
    let sum = 0;
    HORSES.forEach((_, i) => {
      const p = this.progress[i];
      const v = Math.max(0, p - this.prev[i]) / Math.max(dt, 0.001);
      this.prev[i] = p;
      this.spd[i] += (Math.min(1.2, (v * LEN) / 2.6) - this.spd[i]) * Math.min(1, dt * 3);
      const h = this.h3[i];
      const x = X0 + p * LEN;
      h.g.position.x = x;
      h.animate(dt, this.race ? (p >= 1.05 ? this.spd[i] * 0.5 : this.spd[i]) : 0.05);
      lead = Math.max(lead, x);
      sum += x;
      if (this.race && this.spd[i] > 0.2 && Math.random() < dt * 30) {
        this.shards.burst(new THREE.Vector3(x - 0.5, 0.1, laneZ(i) + (Math.random() - 0.5) * 0.4), { count: 2, colors: ['#d9a46b', '#a8743e'], speed: [0.4, 1.4], up: 2, spread: 0.6, gravity: 3, life: [0.3, 0.6], size: 1.2 });
      }
      if (p >= 1 && !this.arrived.has(i)) {
        this.arrived.add(i);
        if (this.arrived.size === 1) this.shards.burst(new THREE.Vector3(X1, 1.5, laneZ(i)), { count: 140, speed: [3, 8], up: 1.6, gravity: 7, life: [1.4, 2.6] });
      }
    });
    // caméra : vue large pendant les paris, suit la tête de course ensuite
    const mean = sum / HORSES.length;
    const want = this.race ? Math.min(X1 - 4, Math.max(X0 + 2.2, mean * 0.3 + lead * 0.7 - 1.5)) : X0 + 2.2 + Math.sin(t * 0.25) * 0.4;
    this.camX += (want - this.camX) * Math.min(1, dt * 2.5);
    this.placeCamera(this.camX);
    this.moveCrowd(t, !!this.race);
    this.flags.forEach((f, k) => (f.rotation.y = Math.sin(t * 2 + k) * 0.4));
    this.shards.update(dt);
  }

  destroy() {
    super.destroy();
    disposeTree(this.view3d.scene);
    this.shards.dispose();
  }
}
