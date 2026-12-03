import * as THREE from 'three';
import gsap from 'gsap';
import { sfx } from '../sfx.ts';
import { isRed, type Card } from '../../../shared/blackjack.ts';
import { BlackjackScene, CARD_H, CARD_W, SHOE, TABLE, type CardSlot } from '../scenes/blackjack.ts';
import type { Ctx } from '../scenes/base.ts';
import { canvasTexture, casinoLights, disposeTree, gold, makeView, mat, mesh, Shards } from './kit.ts';
import { Stage3D, type View3D } from './stage3d.ts';

// La disposition 2D (vue de dessus, en pixels) devient le plan de la table 3D : 100 px = 1 unité.
const S = 1 / 100;
const Z0 = 300;
const to3 = (x: number, y: number) => new THREE.Vector3((x - 800) * S, 0, (y - Z0) * S);
const SHOE3 = to3(SHOE.x, SHOE.y).add(new THREE.Vector3(0, 0.35, 0));
const DEAL_MS = 0.42;

/**
 * Table de Black Jack low-poly : feutre en demi-ellipse, bourrelet en cuir, sabot, rack à jetons,
 * croupier stylisé et lampe au-dessus. Les cartes sont de vraies cartes 3D distribuées depuis le sabot.
 */
/** Caméra de la table (vue d'ensemble). */
const CAM_POS = new THREE.Vector3(0, 9.2, 9.6);
const CAM_LOOK = new THREE.Vector3(0, -0.2, 0.9);

export class Blackjack3DScene extends BlackjackScene {
  view3d: View3D;
  /** Gros plan du ralenti : 0 = vue de la table, 1 = sur la carte. */
  zk = 0;
  zkWas = 0;
  focus = new THREE.Vector3();
  cards3d = new Map<string, { m: THREE.Mesh; card: Card | null }>();
  faceMats = new Map<string, THREE.Material>();
  backMat: THREE.Material;
  edgeMat: THREE.Material;
  cardGeo = new THREE.BoxGeometry(CARD_W * S, 0.012, CARD_H * S);
  chips = new THREE.Group();
  chipMats = new Map<string, THREE.Material>();
  chipGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.06, 12);
  shards = new Shards();
  dealerHead: THREE.Object3D | null = null;
  t3 = 0;

  constructor(ctx: Ctx, hud: HTMLDivElement) {
    super(ctx, hud);
    this.cardLayer.visible = false;
    this.fx.visible = false;
    this.bannerTop = 818; // le croupier reste visible en haut
    this.view3d = makeView({ x: 0, y: 0, w: 1600, h: 900 }, 38);
    const { scene, camera } = this.view3d;
    camera.position.copy(CAM_POS);
    camera.lookAt(CAM_LOOK);
    camera.updateMatrixWorld();
    casinoLights(scene, { size: 9, key: new THREE.Vector3(2, 10, 6), target: new THREE.Vector3(0, 0, 1) });
    const lampLight = new THREE.SpotLight(0xffe2a8, 60, 20, 0.75, 0.55, 1.3);
    lampLight.position.set(0, 6.5, 0.5);
    lampLight.target.position.set(0, 0, 1);
    lampLight.castShadow = true;
    lampLight.shadow.mapSize.set(1024, 1024);
    scene.add(lampLight, lampLight.target);

    this.backMat = new THREE.MeshStandardMaterial({ map: this.backTexture(), roughness: 0.6 });
    this.edgeMat = new THREE.MeshStandardMaterial({ color: 0xf3ecd8, roughness: 0.8 });
    this.buildTable(scene);
    this.buildDealer(scene);
    scene.add(this.chips, this.shards.group);
  }

  protected drawTable() {}

  // ------------------------------------------------------------ décor
  private buildTable(scene: THREE.Scene) {
    const rx = TABLE.rx * S;
    const rz = TABLE.ry * S;
    const cz = (TABLE.cy - Z0) * S;
    const seg = 28;
    const shape = new THREE.Shape();
    shape.moveTo(rx, 0);
    for (let i = 1; i <= seg; i++) {
      const a = (i / seg) * Math.PI;
      shape.lineTo(Math.cos(a) * rx, Math.sin(a) * rz);
    }
    shape.lineTo(rx, 0);
    const felt = new THREE.ExtrudeGeometry(shape, { depth: 0.3, bevelEnabled: false });
    felt.rotateX(Math.PI / 2);
    const feltMesh = mesh(felt, mat(0x0d6b3d, { roughness: 1 }), false);
    feltMesh.receiveShadow = true;
    feltMesh.position.set(0, 0, cz);
    scene.add(feltMesh);
    // inscriptions et liserés peints sur le feutre
    const deco = canvasTexture(2048, 1024, (g) => {
      g.clearRect(0, 0, 2048, 1024);
      const cx = 1024;
      const cy = 0;
      g.strokeStyle = 'rgba(232,197,106,.75)';
      g.lineWidth = 6;
      g.beginPath();
      g.ellipse(cx, cy, 1024 * 0.93, 1024 * 0.93 * (rz / rx) * 1.0, 0, 0, Math.PI);
      g.stroke();
      g.lineWidth = 4;
      g.beginPath();
      g.ellipse(cx, cy, 1024 * 0.56, 1024 * 0.55 * (rz / rx), 0, 0, Math.PI);
      g.stroke();
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = 'rgba(232,197,106,.92)';
      g.font = '64px Righteous, sans-serif';
      g.fillText('BLACK JACK PAIE ×2', cx, 1024 * 0.47 * (rz / rx) + 10);
      g.fillStyle = 'rgba(243,233,198,.75)';
      g.font = '40px Righteous, sans-serif';
      g.fillText('LA BANQUE TIRE JUSQU’À 17', cx, 1024 * 0.47 * (rz / rx) + 80);
      g.font = '120px Limelight, serif';
      g.fillStyle = 'rgba(232,197,106,.18)';
      g.fillText('CASINHOLIC', cx, 200);
    });
    const decoMesh = new THREE.Mesh(new THREE.PlaneGeometry(rx * 2, rx), new THREE.MeshBasicMaterial({ map: deco, transparent: true, depthWrite: false }));
    decoMesh.rotation.x = -Math.PI / 2;
    decoMesh.position.set(0, 0.005, cz + rx / 2);
    scene.add(decoMesh);
    // bourrelet en cuir + filet doré
    const pts = Array.from({ length: seg + 1 }, (_, i) => {
      const a = (i / seg) * Math.PI;
      return new THREE.Vector3(Math.cos(a) * (rx + 0.22), 0.05, cz + Math.sin(a) * (rz + 0.22));
    });
    const curve = new THREE.CatmullRomCurve3(pts);
    scene.add(mesh(new THREE.TubeGeometry(curve, 48, 0.32, 6, false), mat(0x4a1c0c, { roughness: 0.55 })));
    const pts2 = pts.map((p) => new THREE.Vector3(p.x * ((rx - 0.08) / (rx + 0.22)), 0.02, cz + (p.z - cz) * ((rz - 0.08) / (rz + 0.22))));
    scene.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts2), 48, 0.05, 4, false), gold()));
    // côté croupier : bord droit, rack à jetons, sabot
    const edge = mesh(new THREE.BoxGeometry(rx * 2 + 0.6, 0.4, 0.5), mat(0x3a1408));
    edge.position.set(0, -0.08, cz - 0.15);
    scene.add(edge);
    const rack = mesh(new THREE.BoxGeometry(3.6, 0.16, 0.7), mat(0x2a0e06));
    rack.position.set(0, 0.06, cz + 0.55);
    scene.add(rack);
    const chipColors = [0xe0354f, 0x1d4ed8, 0x16a34a, 0x111111, 0xe8c56a, 0xfdf6e3];
    chipColors.forEach((c, i) => {
      for (let k = 0; k < 5; k++) {
        const ch = mesh(this.chipGeo, mat(c, { roughness: 0.4 }));
        ch.rotation.z = Math.PI / 2;
        ch.position.set(-1.5 + i * 0.6, 0.22, cz + 0.32 + k * 0.1);
        scene.add(ch);
      }
    });
    const shoe = mesh(new THREE.BoxGeometry(0.95, 0.5, 1.25), mat(0x8c1027, { roughness: 0.4 }));
    shoe.position.copy(to3(SHOE.x, SHOE.y)).add(new THREE.Vector3(0, 0.25, 0));
    shoe.rotation.y = -0.35;
    scene.add(shoe);
    const shoeTop = mesh(new THREE.BoxGeometry(0.85, 0.06, 0.9), gold());
    shoeTop.position.copy(shoe.position).add(new THREE.Vector3(0, 0.28, -0.1));
    shoeTop.rotation.set(-0.25, -0.35, 0);
    scene.add(shoeTop);
    // sol sombre
    const floor = mesh(new THREE.PlaneGeometry(60, 40), mat(0x1a0a0e, { roughness: 1 }), false);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -2.5;
    floor.receiveShadow = true;
    scene.add(floor);
    // lampe suspendue
    const shade = mesh(new THREE.ConeGeometry(1.4, 0.9, 8, 1, true), mat(0x0f5a34, { side: THREE.DoubleSide, roughness: 0.4 }));
    shade.position.set(0, 6.6, 0.5);
    scene.add(shade);
    const bulb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.25, 0), new THREE.MeshBasicMaterial({ color: 0xfff1c8 }));
    bulb.position.set(0, 6.25, 0.5);
    scene.add(bulb);
  }

  /** Croupier stylisé (même style « statuette dorée » que les avatars). */
  private buildDealer(scene: THREE.Scene) {
    const g = new THREE.Group();
    const faceMat = mat(0xdcb55e, { metalness: 0.3, roughness: 0.45 });
    const torso = mesh(new THREE.CylinderGeometry(0.75, 0.95, 1.7, 7), mat(0x151515));
    torso.position.y = 0.85;
    const shirt = mesh(new THREE.BoxGeometry(0.5, 1.2, 0.2), mat(0xf7f3ea));
    shirt.position.set(0, 1.05, 0.68);
    const vest = mesh(new THREE.BoxGeometry(0.9, 1.0, 0.1), mat(0x8c1027));
    vest.position.set(0, 0.75, 0.78);
    const bow = mesh(new THREE.OctahedronGeometry(0.12, 0), mat(0x8c1027));
    bow.scale.set(1.8, 0.8, 0.6);
    bow.position.set(0, 1.62, 0.78);
    const neck = mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.3, 6), faceMat);
    neck.position.y = 1.82;
    const head = mesh(new THREE.IcosahedronGeometry(0.5, 1), faceMat);
    head.scale.set(0.9, 1.05, 0.95);
    head.position.y = 2.35;
    const hair = mesh(new THREE.SphereGeometry(0.5, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2.3), mat(0x1c1c1c));
    hair.position.y = 2.42;
    hair.scale.set(0.95, 0.9, 0.98);
    const eyes = [-0.16, 0.16].map((x) => {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 4), new THREE.MeshBasicMaterial({ color: 0x3b2410 }));
      e.position.set(x, 2.4, 0.45);
      return e;
    });
    const armGeo = new THREE.CylinderGeometry(0.17, 0.2, 1.3, 6);
    for (const s of [-1, 1]) {
      const arm = mesh(armGeo, mat(0x151515));
      arm.position.set(s * 0.85, 0.95, 0.4);
      arm.rotation.set(-1.0, 0, s * 0.25);
      g.add(arm);
      const hand = mesh(new THREE.IcosahedronGeometry(0.16, 0), faceMat);
      hand.position.set(s * 0.95, 0.55, 1.0);
      g.add(hand);
    }
    const headGroup = new THREE.Group();
    headGroup.add(head, hair, ...eyes);
    g.add(torso, shirt, vest, bow, neck, headGroup);
    this.dealerHead = headGroup;
    g.position.set(0, -0.6, (TABLE.cy - Z0) * S - 1.35);
    scene.add(g);
  }

  // ------------------------------------------------------------ cartes
  private backTexture() {
    return canvasTexture(256, 360, (g) => {
      g.fillStyle = '#8c1027';
      g.fillRect(0, 0, 256, 360);
      g.strokeStyle = '#b8304a';
      g.lineWidth = 6;
      for (let k = -360; k < 360; k += 24) {
        g.beginPath();
        g.moveTo(0, k);
        g.lineTo(256, k + 256);
        g.stroke();
      }
      g.strokeStyle = '#e8c56a';
      g.lineWidth = 10;
      g.strokeRect(14, 14, 228, 332);
      g.fillStyle = '#e8c56a';
      g.font = '90px Limelight, serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('C', 128, 186);
    });
  }

  private faceMat(c: Card) {
    const k = c.r + c.s;
    if (!this.faceMats.has(k)) {
      const col = isRed(c.s) ? '#c8102e' : '#161616';
      const tex = canvasTexture(256, 360, (g) => {
        g.fillStyle = '#fffaf0';
        g.fillRect(0, 0, 256, 360);
        g.strokeStyle = '#d9cfb5';
        g.lineWidth = 6;
        g.strokeRect(3, 3, 250, 354);
        g.fillStyle = col;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.font = '64px Righteous, sans-serif';
        g.fillText(c.r, 46, 50);
        g.font = '48px "Segoe UI Symbol", serif';
        g.fillText(c.s, 46, 108);
        g.save();
        g.translate(210, 310);
        g.rotate(Math.PI);
        g.font = '64px Righteous, sans-serif';
        g.fillText(c.r, 0, -10);
        g.restore();
        g.font = '150px "Segoe UI Symbol", serif';
        g.fillText(c.s, 140, 200);
      });
      this.faceMats.set(k, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55 }));
    }
    return this.faceMats.get(k)!;
  }

  private matsFor(c: Card | null) {
    const e = this.edgeMat;
    return [e, e, c ? this.faceMat(c) : this.backMat, this.backMat, e, e];
  }

  protected clearCards() {
    super.clearCards();
    this.cards3d?.forEach((x) => {
      gsap.killTweensOf([x.m.position, x.m.rotation]);
      x.m.removeFromParent();
    });
    this.cards3d?.clear();
    this.chips?.clear();
  }

  /** Pas de ralenti 2D (calque Pixi caché) : la 3D a le sien. */
  protected slowMo2D() {}

  /** Ralenti 3D : la caméra plonge sur la carte, qui se relève vers la banque, se retourne de gauche à droite de plus en plus lentement, puis se pose. */
  private slowMo3D(m: THREE.Mesh, sl: CardSlot) {
    const t = this.target(sl);
    this.focus.set(t.x, 0.9, t.z);
    sfx.bassDrop();
    const tl = gsap.timeline();
    tl.to(this, { zk: 1, duration: 0.8, ease: 'power2.out' }, 0);
    tl.to(m.position, { x: t.x, z: t.z, duration: 0.8, ease: 'power2.out' }, 0);
    tl.to(m.position, { y: 0.9, duration: 0.8, ease: 'power2.out' }, 0);
    // la carte se relève côté croupier (bord du fond en haut) : son DOS fait face à la caméra, la face reste cachée
    tl.to(m.rotation, { y: -sl.rot, x: 0.75, duration: 0.8 }, 0);
    // puis elle se retourne de gauche à droite autour de son grand axe : jusqu'à la tranche vite,
    // la face se découvre ensuite au ralenti
    tl.to(m.rotation, { z: Math.PI / 2, duration: 0.45, ease: 'power1.in' }, 0.8);
    tl.to(m.rotation, { z: 0, duration: 0.95, ease: 'power2.out', onComplete: () => sfx.slam() }, 1.25);
    tl.to(m.rotation, { x: 0, duration: 0.3 }, 2.25);
    tl.to(m.position, { y: t.y, duration: 0.3, ease: 'power2.in' }, 2.25);
    tl.to(this, { zk: 0, duration: 0.6, ease: 'power2.inOut' }, 2.3);
  }

  protected syncCards() {
    super.syncCards();
    if (!this.view3d) return;
    const deal = this.phase === 'deal';
    const fresh = this.slots.filter((sl) => !this.cards3d.has(sl.key)).sort((a, b) => a.order - b.order);
    fresh.forEach((sl, idx) => {
      const m = new THREE.Mesh(this.cardGeo, this.matsFor(sl.card) as any);
      m.castShadow = true;
      m.receiveShadow = true;
      m.position.copy(SHOE3);
      m.rotation.set(0, 0.35, Math.PI); // face cachée dans le sabot
      this.view3d.scene.add(m);
      if (sl.key === this.suspKey) {
        this.cards3d.set(sl.key, { m, card: sl.card });
        this.slowMo3D(m, sl);
        return;
      }
      const target = this.target(sl);
      const delay = deal ? sl.order * DEAL_MS : idx * 0.15;
      const tl = gsap.timeline({ delay });
      tl.to(m.position, { x: target.x, z: target.z, duration: 0.5, ease: 'power2.out' }, 0);
      tl.to(m.position, { y: 0.7, duration: 0.25, ease: 'power1.out' }, 0);
      tl.to(m.position, { y: target.y, duration: 0.25, ease: 'power1.in' }, 0.25);
      tl.to(m.rotation, { y: -sl.rot, z: sl.card ? 0 : Math.PI, duration: 0.5 }, 0);
      this.cards3d.set(sl.key, { m, card: sl.card });
    });
    for (const sl of this.slots) {
      const x = this.cards3d.get(sl.key);
      if (!x || fresh.includes(sl)) continue;
      const t = this.target(sl);
      if (Math.abs(x.m.position.x - t.x) > 0.01 && !gsap.isTweening(x.m.position)) gsap.to(x.m.position, { x: t.x, z: t.z, duration: 0.3 });
      if (!x.card && sl.card) {
        // la banque retourne sa carte cachée
        x.card = sl.card;
        x.m.material = this.matsFor(sl.card) as any;
        x.m.rotation.z = Math.PI;
        const tl = gsap.timeline();
        tl.to(x.m.position, { y: 0.5, duration: 0.2 }, 0);
        tl.to(x.m.rotation, { z: 0, duration: 0.4, ease: 'power2.inOut' }, 0.05);
        tl.to(x.m.position, { y: t.y, duration: 0.2 }, 0.3);
      }
    }
  }

  private target(sl: CardSlot) {
    const p = to3(sl.x, sl.y);
    const k = Number(sl.key.split(':')[1]) || 0;
    p.y = 0.02 + k * 0.014;
    return p;
  }

  /** Piles de jetons devant chaque joueur (couleur du joueur, une pièce par gorgée misée). */
  private syncChips(g: any) {
    this.chips.clear();
    for (const h of g.hands ?? []) {
      const s = this.seats.get(h.pid);
      const p = this.ctx.player(h.pid);
      if (!s || !p) continue;
      const base = to3(s.x, s.y);
      const toward = new THREE.Vector3(-base.x, 0, (TABLE.cy - Z0) * S - base.z).normalize().multiplyScalar(1.05);
      if (!this.chipMats.has(p.color)) this.chipMats.set(p.color, mat(p.color, { roughness: 0.45 }));
      const m = this.chipMats.get(p.color)!;
      for (let k = 0; k < h.bet; k++) {
        const ch = new THREE.Mesh(this.chipGeo, m);
        ch.castShadow = true;
        ch.position.set(base.x + toward.x, 0.04 + k * 0.065, base.z + toward.z);
        this.chips.add(ch);
      }
    }
  }

  update(s: any) {
    super.update(s);
    this.syncChips(s.game);
  }

  protected celebrate(g: any) {
    super.celebrate(g);
    for (const [pid, o] of Object.entries(g.outcome ?? {}) as [string, any][]) {
      const s = this.seats.get(pid);
      if (!s || !o.give) continue;
      this.shards.burst(to3(s.x, s.y).add(new THREE.Vector3(0, 0.4, 0)), { count: o.result === 'blackjack' ? 120 : 45, speed: [2, 6], up: 1.6, gravity: 7, life: [1, 2] });
    }
  }

  protected labelPos(pid: string) {
    const s = this.seats.get(pid)!;
    const p = Stage3D.project(this.view3d, to3(s.x, s.y + CARD_H * 0.62 * this.cardScale));
    return { x: Math.round(p.x), y: Math.round(p.y) };
  }

  protected dealerLabelPos() {
    const p = Stage3D.project(this.view3d, to3(800, 200 + CARD_H * 0.62));
    return { x: Math.round(p.x), y: Math.round(p.y) };
  }

  tick(dt: number) {
    super.tick(dt);
    this.t3 += dt;
    // caméra : vue de la table ↔ gros plan sur la carte en ralenti
    const z = this.zk * this.zk * (3 - 2 * this.zk);
    if (z > 0.0005 || this.zkWas > 0.0005) {
      const cam = this.view3d.camera;
      const close = this.focus.clone().add(new THREE.Vector3(0, 3.4, 3.2));
      cam.position.lerpVectors(CAM_POS, close, z);
      cam.lookAt(CAM_LOOK.clone().lerp(this.focus, z));
      cam.updateMatrixWorld();
    }
    this.zkWas = z;
    if (this.dealerHead) this.dealerHead.rotation.y = Math.sin(this.t3 * 0.6) * 0.25;
    this.shards.update(dt);
  }

  destroy() {
    super.destroy();
    disposeTree(this.view3d.scene);
    this.faceMats.forEach((m) => m.dispose());
    this.chipMats.forEach((m) => m.dispose());
    this.shards.dispose();
  }
}
