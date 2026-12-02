import * as THREE from 'three';
import { WHEEL_ORDER, numberColor } from '../../../shared/game-data.ts';
import { RouletteScene } from '../scenes/roulette.ts';
import type { Ctx } from '../scenes/base.ts';
import { canvasTexture, casinoLights, disposeTree, gold, makeView, mat, mesh, Shards } from './kit.ts';
import type { View3D } from './stage3d.ts';

// L'échelle 2D (pixels) → 3D (unités) : la poche extérieure (300 px) = 1 unité.
const K = 1 / 300;
const SLOT = (Math.PI * 2) / 37;
const pocketAngle = (i: number) => i * SLOT - Math.PI / 2;
const R_IN = 218 * K;
const R_OUT = 300 * K;
const R_TRACK = 342 * K;
const R_REST = 238 * K;
const CELL: Record<string, string> = { rouge: '#c8102e', noir: '#1a1a1a', vert: '#0a8a3a' };
const SEG = 37;

/**
 * Roulette en 3D low-poly. Toute la logique (mises, tirage, trajectoire de la bille)
 * vient de la scène 2D : on lit wheelAngle / ballWorld / ballR à chaque frame.
 */
export class Roulette3DScene extends RouletteScene {
  view3d: View3D;
  rotor = new THREE.Group();
  ball3d: THREE.Mesh;
  ballShadow: THREE.Mesh;
  glow: THREE.Mesh;
  shards = new Shards();
  prevMode = '';
  bounceT = 0;
  prevR = 0;

  constructor(ctx: Ctx, hud: HTMLDivElement) {
    super(ctx, hud);
    // zone gauche de l'écran : la roue est centrée sur (420, 470) comme en 2D
    this.view3d = makeView({ x: 0, y: 40, w: 840, h: 860 }, 34);
    const { scene, camera } = this.view3d;
    camera.position.set(0, 4.35, 3.05);
    camera.lookAt(0, -0.05, 0.08);
    casinoLights(scene, { size: 3, key: new THREE.Vector3(1.8, 6, 3) });
    const spot = new THREE.SpotLight(0xfff0c8, 18, 12, 0.5, 0.6, 1.4);
    spot.position.set(0, 5.5, 0.6);
    scene.add(spot, spot.target);

    this.buildTable(scene);
    this.buildBowl(scene);
    this.buildRotor();
    scene.add(this.rotor);

    this.ball3d = mesh(new THREE.IcosahedronGeometry(0.042, 1), mat(0xf6f6f6, { roughness: 0.25, metalness: 0.1, emissive: 0x333333 }));
    scene.add(this.ball3d);
    this.ballShadow = new THREE.Mesh(new THREE.CircleGeometry(0.05, 10), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
    this.ballShadow.rotation.x = -Math.PI / 2;
    scene.add(this.ballShadow);

    // case gagnante qui pulse (enfant du rotor → tourne avec lui)
    const shape = new THREE.Shape();
    shape.absarc(0, 0, R_OUT - 0.005, -SLOT / 2, SLOT / 2, false);
    shape.absarc(0, 0, R_IN + 0.005, SLOT / 2, -SLOT / 2, true);
    const gg = new THREE.ShapeGeometry(shape);
    gg.rotateX(Math.PI / 2);
    this.glow = new THREE.Mesh(gg, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide }));
    this.glow.position.y = 0.075;
    this.glow.visible = false;
    this.rotor.add(this.glow);

    scene.add(this.shards.group);
  }

  /** 3D : la caméra glisse vers la bille quand elle va tomber, puis revient. */
  protected applyZoom() {
    if (!this.view3d || !this.ball3d) return;
    const z = this.zoomZ * this.zoomZ * (3 - 2 * this.zoomZ);
    const cam = this.view3d.camera;
    const look0 = new THREE.Vector3(0, -0.05, 0.08);
    const pos0 = new THREE.Vector3(0, 4.35, 3.05);
    const ball = this.ball3d.position;
    const dir = pos0.clone().sub(look0).normalize();
    const look1 = ball.clone();
    const pos1 = ball.clone().addScaledVector(dir, 2.1);
    cam.position.lerpVectors(pos0, pos1, z);
    cam.lookAt(look0.lerp(look1, z));
  }

  // La 2D ne dessine plus la roue ni la bille (le tapis, les jetons et le badge restent).
  protected drawBowl() {}
  protected drawWheel() {}
  protected drawBall() {}

  private buildTable(scene: THREE.Scene) {
    // pas de sol : le tapis de la page reste visible ; juste une ombre douce sous la roue
    const tex = canvasTexture(256, 256, (g) => {
      const grd = g.createRadialGradient(128, 128, 60, 128, 128, 128);
      grd.addColorStop(0, 'rgba(0,0,0,0.6)');
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd;
      g.fillRect(0, 0, 256, 256);
    });
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.4), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2;
    sh.position.set(0.08, -0.28, 0.12);
    scene.add(sh);
  }

  private buildBowl(scene: THREE.Scene) {
    // profil du bol en bois (tourné autour de Y) : rebord, piste de la bille, pente vers le cylindre
    const p = [
      [0.95, -0.27], [1.36, -0.27], [1.42, -0.18], [1.4, 0.2], [1.33, 0.24], [1.24, 0.22],
      [1.2, 0.2], [1.17, 0.19], [1.05, 0.11], [1.02, 0.02], [0.95, 0.0],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    const wood = mesh(new THREE.LatheGeometry(p, SEG), mat(0x6e3512, { roughness: 0.5 }));
    scene.add(wood);
    // filet doré sur le rebord
    const rim = mesh(new THREE.TorusGeometry(1.4, 0.022, 4, SEG), gold());
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.21;
    scene.add(rim);
    // piste sombre où roule la bille
    const track = mesh(new THREE.RingGeometry(1.05, 1.22, SEG, 1), mat(0x2b1507, { roughness: 0.35, side: THREE.DoubleSide }), false);
    track.rotation.x = -Math.PI / 2;
    track.position.y = 0.13;
    track.receiveShadow = true;
    scene.add(track);
    // losanges déflecteurs
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + SLOT / 2;
      const d = mesh(new THREE.OctahedronGeometry(0.045, 0), gold());
      d.scale.set(0.6, 0.5, 1.4);
      d.position.set(Math.cos(a) * 1.08, 0.12, Math.sin(a) * 1.08);
      d.rotation.y = -a;
      scene.add(d);
    }
  }

  private buildRotor() {
    // disque des cases : couleurs + numéros peints sur une texture (angles identiques à la 2D)
    const S = 1024;
    const tex = canvasTexture(S, S, (g) => {
      const c = S / 2;
      const px = (r: number) => (r / R_OUT) * (S / 2) * 0.985;
      g.translate(c, c);
      g.fillStyle = '#c9a13b';
      g.beginPath();
      g.arc(0, 0, S / 2, 0, Math.PI * 2);
      g.fill();
      WHEEL_ORDER.forEach((n, i) => {
        const a = pocketAngle(i);
        g.fillStyle = CELL[numberColor(n)];
        g.beginPath();
        g.arc(0, 0, px(R_OUT), a - SLOT / 2, a + SLOT / 2);
        g.arc(0, 0, px(R_IN), a + SLOT / 2, a - SLOT / 2, true);
        g.closePath();
        g.fill();
        g.save();
        g.rotate(a + Math.PI / 2);
        g.fillStyle = '#fdf6e3';
        g.font = '38px Righteous, Trebuchet MS, sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(String(n), 0, -px(276 * K));
        g.restore();
      });
      g.strokeStyle = '#e8c060';
      g.lineWidth = 3;
      g.beginPath();
      g.arc(0, 0, px(R_IN + 24 * K), 0, Math.PI * 2);
      g.stroke();
    });
    const top = mesh(new THREE.CircleGeometry(R_OUT + 0.025, SEG * 2), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45, metalness: 0.1 }), false);
    top.geometry.rotateX(-Math.PI / 2);
    top.position.y = 0.06;
    top.receiveShadow = true;
    this.rotor.add(top);
    // flanc du rotor
    const side = mesh(new THREE.CylinderGeometry(R_OUT + 0.025, R_OUT - 0.02, 0.1, SEG, 1, true), mat(0x7a4a1f));
    side.position.y = 0.01;
    this.rotor.add(side);
    // séparateurs de cases en relief
    const fretGeo = new THREE.BoxGeometry(R_OUT - R_IN, 0.04, 0.012);
    const fretMat = gold();
    WHEEL_ORDER.forEach((_, i) => {
      const a = pocketAngle(i) - SLOT / 2;
      const f = mesh(fretGeo, fretMat);
      const r = (R_IN + R_OUT) / 2;
      f.position.set(Math.cos(a) * r, 0.08, Math.sin(a) * r);
      f.rotation.y = -a;
      this.rotor.add(f);
    });
    // cône central en bois et tourelle dorée à 4 branches
    const cone = mesh(new THREE.CylinderGeometry(0.16, R_IN, 0.16, 12), mat(0x9a5f2a));
    cone.position.y = 0.14;
    this.rotor.add(cone);
    const turret = new THREE.Group();
    const g = gold();
    const post = mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.3, 8), g);
    post.position.y = 0.33;
    turret.add(post);
    const knob = mesh(new THREE.OctahedronGeometry(0.06, 0), g);
    knob.position.y = 0.5;
    turret.add(knob);
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2;
      const arm = mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.42, 6), g);
      arm.rotation.z = Math.PI / 2;
      arm.position.set(Math.cos(a) * 0.21, 0.3, Math.sin(a) * 0.21);
      arm.rotation.y = -a;
      turret.add(arm);
      const tip = mesh(new THREE.IcosahedronGeometry(0.03, 0), g);
      tip.position.set(Math.cos(a) * 0.42, 0.3, Math.sin(a) * 0.42);
      turret.add(tip);
    }
    this.rotor.add(turret);
  }

  /** Hauteur de la bille selon son rayon : piste (haut) → cases (bas). */
  private ballY(r: number) {
    if (r >= 1.1) return 0.17;
    if (r <= R_OUT) return 0.1;
    return 0.1 + ((r - R_OUT) / (1.1 - R_OUT)) * 0.07;
  }

  tick(dt: number) {
    super.tick(dt);
    this.rotor.rotation.y = -this.wheelAngle;
    const r = this.ballR * K;
    // petits rebonds quand la bille change brusquement de rayon
    if (Math.abs(r - this.prevR) > 0.004 && this.mode === 'spin') this.bounceT = Math.min(1, this.bounceT + Math.abs(r - this.prevR) * 25);
    this.prevR = r;
    this.bounceT = Math.max(0, this.bounceT - dt * 3);
    const y = this.ballY(r) + Math.abs(Math.sin(performance.now() / 70)) * 0.06 * this.bounceT;
    this.ball3d.position.set(Math.cos(this.ballWorld) * r, y, Math.sin(this.ballWorld) * r);
    this.ball3d.rotation.y -= dt * 20;
    this.ballShadow.position.set(this.ball3d.position.x + 0.015, this.ballY(r) - 0.035, this.ball3d.position.z + 0.02);

    if (this.mode !== this.prevMode) {
      if (this.mode === 'rest') {
        this.glow.rotation.y = -pocketAngle(this.target);
        this.glow.visible = true;
        this.shards.burst(this.ball3d.position.clone(), { count: 26, speed: [0.6, 1.8], gravity: 4, life: [0.5, 1], size: 0.5, colors: ['#ffe17a', '#ffffff'], glow: true });
      } else this.glow.visible = false;
      this.prevMode = this.mode;
    }
    if (this.glow.visible) (this.glow.material as THREE.MeshBasicMaterial).opacity = 0.35 + Math.sin(this.glowT * 6) * 0.25;
    this.shards.update(dt);
  }

  destroy() {
    super.destroy();
    disposeTree(this.view3d.scene);
    this.shards.dispose();
  }
}

void R_TRACK;
void R_REST;
