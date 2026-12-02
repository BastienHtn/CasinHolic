import * as THREE from 'three';
import { PACHI, PINS, SLOTS, TULIPS, slotWidth, slotX } from '../../../shared/pachinko.ts';
import { PachinkoScene } from '../scenes/pachinko.ts';
import type { Ctx } from '../scenes/base.ts';
import { canvasTexture, casinoLights, disposeTree, gold, makeView, mat, mesh, Shards } from './kit.ts';
import type { View3D } from './stage3d.ts';

// plateau (pixels 600×840) → monde : 100 px = 1 unité, origine en bas au centre
const S = 0.01;
const bx = (x: number) => (x - PACHI.cx) * S;
const by = (y: number) => (PACHI.H - y) * S;
const BALL_Z = 0.1;

/**
 * Pachinko 3D low-poly : caisse laquée, clous en laiton, tulipes, billes chromées.
 * La caméra regarde le plateau bien en face : le plan du plateau tombe exactement
 * sur sa place en 2D, les « +15 » et confettis Pixi restent alignés.
 */
export class Pachinko3DScene extends PachinkoScene {
  view3d: View3D;
  balls3: THREE.Mesh[] = [];
  tulips3: { g: THREE.Group; m: THREE.MeshStandardMaterial }[] = [];
  slots3: THREE.MeshStandardMaterial[] = [];
  bulbs: THREE.MeshStandardMaterial[] = [];
  shards = new Shards();
  jackpotT = 0;
  prevFlash = TULIPS.map(() => 0);

  constructor(ctx: Ctx, hud: HTMLDivElement) {
    super(ctx, hud);
    // zone centrale de 680×900 centrée sur x = 800 ; 900 px ↔ 9 unités au plan z = 0
    this.view3d = makeView({ x: 460, y: 0, w: 680, h: 900 }, 40);
    const { scene, camera } = this.view3d;
    const d = 4.5 / Math.tan(THREE.MathUtils.degToRad(20));
    camera.position.set(0, 4.2, d);
    camera.lookAt(0, 4.2, 0);
    casinoLights(scene, { size: 6, key: new THREE.Vector3(2, 9, 8), target: new THREE.Vector3(0, 4, 0) });
    const front = new THREE.PointLight(0xffe8c0, 30, 30, 1.6);
    front.position.set(-2, 6, 5);
    scene.add(front);
    this.buildCabinet(scene);
    this.buildBoard(scene);
    const ballGeo = new THREE.IcosahedronGeometry(PACHI.ball * S, 1);
    const ballMat = mat(0xd8dee4, { metalness: 0.85, roughness: 0.25, emissive: 0x222222 });
    for (let i = 0; i < PACHI.balls; i++) {
      const b = mesh(ballGeo, ballMat);
      b.visible = false;
      this.balls3.push(b);
      scene.add(b);
    }
    scene.add(this.shards.group);
  }

  protected drawBoard() {}
  protected draw2D() {}

  private buildCabinet(scene: THREE.Scene) {
    const lacquer = mat(0x6a0f22, { roughness: 0.4 });
    const W = PACHI.W * S;
    const H = PACHI.H * S;
    // dos de la caisse
    const back = mesh(new THREE.BoxGeometry(W + 0.9, H + 0.7, 0.4), lacquer);
    back.position.set(0, H / 2, -0.25);
    scene.add(back);
    // cadre : montants + traverse basse (le haut est arrondi par l'arc doré)
    const frame = (w: number, h: number, x: number, y: number) => {
      const m = mesh(new THREE.BoxGeometry(w, h, 0.36), lacquer);
      m.position.set(x, y, 0.1);
      scene.add(m);
    };
    frame(0.34, H + 0.5, -W / 2 - 0.2, H / 2);
    frame(0.34, H + 0.5, W / 2 + 0.2, H / 2);
    frame(W + 0.74, 0.3, 0, -0.12);
    // coins hauts remplis (au-dessus de l'arc)
    const corner = new THREE.Shape();
    const R = PACHI.R * S;
    const cy = by(PACHI.cy);
    corner.moveTo(-W / 2, cy);
    corner.lineTo(-W / 2, H + 0.05);
    corner.lineTo(W / 2, H + 0.05);
    corner.lineTo(W / 2, cy);
    corner.absarc(0, cy, R, 0, Math.PI, false);
    const cm = mesh(new THREE.ExtrudeGeometry(corner, { depth: 0.36, bevelEnabled: false, curveSegments: 18 }), lacquer);
    cm.position.z = -0.08;
    scene.add(cm);
    // arc doré (rail de la bille) et filets
    const rail = mesh(new THREE.TorusGeometry(R, 0.05, 5, 40, Math.PI), gold());
    rail.position.set(0, cy, 0.12);
    scene.add(rail);
    for (const x of [-W / 2, W / 2]) {
      const f = mesh(new THREE.BoxGeometry(0.08, cy, 0.1), gold());
      f.position.set(x, cy / 2, 0.12);
      scene.add(f);
    }
    // ampoules tout autour du plateau
    const bulbGeo = new THREE.IcosahedronGeometry(0.07, 0);
    const n = 26;
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      let x: number, y: number;
      if (u < 0.25) {
        x = -W / 2 - 0.2;
        y = 0.3 + (u / 0.25) * (cy - 0.3);
      } else if (u > 0.75) {
        x = W / 2 + 0.2;
        y = 0.3 + ((1 - u) / 0.25) * (cy - 0.3);
      } else {
        const a = Math.PI - ((u - 0.25) / 0.5) * Math.PI;
        x = Math.cos(a) * (R + 0.2);
        y = cy + Math.sin(a) * (R + 0.2);
      }
      const m = new THREE.MeshStandardMaterial({ color: 0xfff1c0, emissive: 0xffc04a, emissiveIntensity: 1, flatShading: true });
      const b = mesh(bulbGeo, m, false);
      b.position.set(x, y, 0.32);
      this.bulbs.push(m);
      scene.add(b);
    }
    // bac à billes + poignée de lancement en bas à droite
    const tray = mesh(new THREE.BoxGeometry(W + 0.6, 0.5, 0.9), mat(0x2a0a12, { roughness: 0.5 }));
    tray.position.set(0, -0.5, 0.35);
    scene.add(tray);
    const trayLip = mesh(new THREE.BoxGeometry(W + 0.6, 0.06, 0.06), gold());
    trayLip.position.set(0, -0.24, 0.8);
    scene.add(trayLip);
    const knob = mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.25, 10), mat(0xe0354f, { roughness: 0.35 }));
    knob.rotation.x = Math.PI / 2;
    knob.position.set(W / 2 - 0.25, -0.5, 0.9);
    scene.add(knob);
    // sol
    const floor = mesh(new THREE.PlaneGeometry(40, 40), mat(0x14060a, { roughness: 1 }), false);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.76;
    scene.add(floor);
  }

  private buildBoard(scene: THREE.Scene) {
    const { W, H, cx, cy, R, left, right, laneX, laneTop, floor } = PACHI;
    // fond peint (texture) : violet, halos, étoiles, valeurs des cases
    const tex = canvasTexture(W, H, (g) => {
      g.fillStyle = '#241040';
      g.fillRect(0, 0, W, H);
      const grd = g.createRadialGradient(cx, 470, 20, cx, 470, 300);
      grd.addColorStop(0, 'rgba(160,70,230,.55)');
      grd.addColorStop(1, 'rgba(160,70,230,0)');
      g.fillStyle = grd;
      g.fillRect(0, 0, W, H);
      for (let i = 0; i < 60; i++) {
        g.fillStyle = `rgba(255,225,122,${0.12 + Math.random() * 0.2})`;
        const x = left + Math.random() * (laneX - left);
        const y = 60 + Math.random() * 660;
        g.beginPath();
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          const r = k % 2 ? 1.5 : 4.5;
          g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
        }
        g.fill();
      }
      g.fillStyle = '#3a2a2a';
      g.fillRect(laneX + 6, floor - 40, right - laneX - 12, 54);
      // cases du bas
      const sw = slotWidth();
      SLOTS.forEach((v, i) => {
        g.fillStyle = v ? '#1f6b4a' : '#0c0c0c';
        g.fillRect(left + sw * i + 3, floor - 2, sw - 6, 34);
        g.fillStyle = v ? '#ffe17a' : '#555';
        g.font = `${v ? 24 : 18}px Righteous, Trebuchet MS, sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(v ? String(v) : '✕', slotX(i), floor + 15);
      });
      g.font = '22px Righteous, Trebuchet MS, sans-serif';
      g.fillStyle = '#ffe17a';
      TULIPS.forEach((t) => g.fillText(t.label, t.x, t.y - 44));
      g.font = '26px Righteous, Trebuchet MS, sans-serif';
      g.fillStyle = 'rgba(232,197,106,.5)';
      g.fillText('CASINHOLIC', cx, 110);
    });
    const plane = mesh(new THREE.PlaneGeometry(W * S, H * S), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }), false);
    plane.position.set(0, (H * S) / 2, 0);
    plane.receiveShadow = true;
    scene.add(plane);
    // clous (instanciés)
    const pinGeo = new THREE.CylinderGeometry(PACHI.pin * S, PACHI.pin * S, 0.2, 6);
    pinGeo.rotateX(Math.PI / 2);
    const pins = new THREE.InstancedMesh(pinGeo, mat(0xf2d27a, { metalness: 0.7, roughness: 0.3 }), PINS.length);
    const o = new THREE.Object3D();
    PINS.forEach(([x, y], i) => {
      o.position.set(bx(x), by(y), 0.1);
      o.updateMatrix();
      pins.setMatrixAt(i, o.matrix);
    });
    pins.castShadow = true;
    scene.add(pins);
    // paroi du couloir de lancement
    const wall = mesh(new THREE.BoxGeometry(0.05, (floor - laneTop + 20) * S, 0.2), gold());
    wall.position.set(bx(laneX), by((laneTop + floor + 20) / 2), 0.1);
    scene.add(wall);
    // séparateurs des cases
    for (let i = 1; i < SLOTS.length; i++) {
      const sep = mesh(new THREE.BoxGeometry(0.03, 0.6, 0.2), gold());
      sep.position.set(bx(left + slotWidth() * i), by(770), 0.1);
      scene.add(sep);
    }
    // cases : plaques qui s'illuminent
    SLOTS.forEach((v, i) => {
      const m = new THREE.MeshStandardMaterial({ color: v ? 0x1f6b4a : 0x0c0c0c, transparent: true, opacity: 0, emissive: 0xffe17a, emissiveIntensity: 0 });
      const p = new THREE.Mesh(new THREE.PlaneGeometry((slotWidth() - 6) * S, 0.34), m);
      p.position.set(bx(slotX(i)), by(floor + 15), 0.02);
      this.slots3.push(m);
      scene.add(p);
    });
    // tulipes : corolle low-poly + feuilles
    TULIPS.forEach((t, i) => {
      const g = new THREE.Group();
      const big = i === 0;
      const m = mat(big ? 0xff4d8d : 0xff8fb8, { emissive: 0x000000 });
      const cup = mesh(new THREE.CylinderGeometry(big ? 0.27 : 0.23, 0.1, 0.32, 6, 1, true), m);
      m.side = THREE.DoubleSide;
      g.add(cup);
      for (let k = 0; k < 3; k++) {
        const petal = mesh(new THREE.ConeGeometry(0.09, 0.22, 4), m);
        petal.position.set((k - 1) * (big ? 0.2 : 0.17), 0.2, 0.03);
        g.add(petal);
      }
      const stem = mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.25, 5), mat(0x3ddc97));
      stem.position.y = -0.28;
      g.add(stem);
      const leaf = mesh(new THREE.OctahedronGeometry(0.08, 0), mat(0x3ddc97));
      leaf.scale.set(1.6, 0.6, 0.5);
      leaf.position.set(0.1, -0.3, 0);
      g.add(leaf);
      g.position.set(bx(t.x), by(t.y) - 0.04, 0.16);
      this.tulips3.push({ g, m });
      scene.add(g);
    });
    void R;
    void cy;
  }

  tick(dt: number) {
    super.tick(dt);
    this.balls.forEach((b, i) => {
      const m = this.balls3[i];
      m.visible = b.visible;
      if (b.visible) {
        m.position.set(bx(b.x), by(b.y), BALL_Z);
        m.rotation.z -= dt * 9;
      }
    });
    // tulipes qui sautillent et s'illuminent, jackpot = ampoules en folie
    this.tulips3.forEach(({ g, m }, i) => {
      const f = this.tulipFlash[i];
      g.scale.setScalar(1 + Math.max(0, Math.sin(f * 14)) * 0.25 * Math.min(1, f));
      m.emissive.set(f > 0 ? 0xffe17a : 0x000000);
      m.emissiveIntensity = f > 0 ? 0.4 + Math.abs(Math.sin(f * 12)) * 0.6 : 0;
      if (f > this.prevFlash[i] + 0.5) {
        this.shards.burst(g.position.clone().add(new THREE.Vector3(0, 0.2, 0.3)), { count: i === 0 ? 60 : 24, speed: [1, 3.5], gravity: 4, life: [0.6, 1.3], size: 1.2 });
        if (i === 0) this.jackpotT = 3;
      }
      this.prevFlash[i] = f;
    });
    this.slots3.forEach((m, i) => {
      const f = this.slotFlash[i];
      m.opacity = f > 0 ? 0.9 : 0;
      m.emissiveIntensity = f > 0 ? Math.abs(Math.sin(f * 16)) * 0.9 : 0;
    });
    this.jackpotT = Math.max(0, this.jackpotT - dt);
    const speed = this.jackpotT > 0 ? 14 : 3;
    this.bulbs.forEach((m, i) => {
      const on = Math.sin(this.t * speed + i * (this.jackpotT > 0 ? 1.7 : 0.6)) > 0;
      m.emissiveIntensity = on ? 1.4 : 0.15;
      m.emissive.set(this.jackpotT > 0 && i % 2 ? 0xff4d8d : 0xffc04a);
    });
    this.shards.update(dt);
  }

  destroy() {
    super.destroy();
    disposeTree(this.view3d.scene);
    this.shards.dispose();
  }
}
