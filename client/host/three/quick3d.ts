import * as THREE from 'three';
import { BOTTLES, bottle } from '../../../shared/quick.ts';
import { BarScene, GuichetScene } from '../scenes/quick.ts';
import { clamp01, ease, lerp, type Ctx } from '../scenes/base.ts';
import { canvasTexture, casinoLights, disposeTree, gold, makeView, mat, mesh, Shards } from './kit.ts';
import { Stage3D, type View3D } from './stage3d.ts';

/** Personnage low-poly (buste derrière le comptoir) : croupier ou client. */
function makePerson(o: { suit: number; hair: number; tie?: number; hat?: number; vest?: number }) {
  const g = new THREE.Group();
  const face = mat(0xdcb55e, { metalness: 0.3, roughness: 0.45 });
  const torso = mesh(new THREE.CylinderGeometry(0.75, 0.95, 1.7, 7), mat(o.suit));
  torso.position.y = 0.85;
  const shirt = mesh(new THREE.BoxGeometry(0.5, 1.2, 0.2), mat(0xf7f3ea));
  shirt.position.set(0, 1.05, 0.68);
  g.add(torso, shirt);
  if (o.vest) {
    const vest = mesh(new THREE.BoxGeometry(0.9, 1.0, 0.1), mat(o.vest));
    vest.position.set(0, 0.75, 0.78);
    g.add(vest);
  }
  if (o.tie) {
    const bow = mesh(new THREE.OctahedronGeometry(0.12, 0), mat(o.tie));
    bow.scale.set(1.8, 0.8, 0.6);
    bow.position.set(0, 1.62, 0.78);
    g.add(bow);
  }
  const neck = mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.3, 6), face);
  neck.position.y = 1.82;
  const head = new THREE.Group();
  const skull = mesh(new THREE.IcosahedronGeometry(0.5, 1), face);
  skull.scale.set(0.9, 1.05, 0.95);
  const hair = mesh(new THREE.SphereGeometry(0.5, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2.3), mat(o.hair));
  hair.position.y = 0.07;
  hair.scale.set(0.95, 0.9, 0.98);
  head.add(skull, hair);
  for (const x of [-0.16, 0.16]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 4), new THREE.MeshBasicMaterial({ color: 0x3b2410 }));
    e.position.set(x, 0.05, 0.45);
    head.add(e);
  }
  if (o.hat) {
    const brim = mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.05, 10), mat(o.hat));
    brim.position.y = 0.36;
    const top = mesh(new THREE.CylinderGeometry(0.36, 0.4, 0.42, 10), mat(o.hat));
    top.position.y = 0.58;
    head.add(brim, top);
  }
  head.position.y = 2.35;
  g.add(neck, head);
  const arms: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(s * 0.82, 1.5, 0.1);
    const arm = mesh(new THREE.CylinderGeometry(0.17, 0.2, 1.2, 6), mat(o.suit));
    arm.position.y = -0.6;
    const hand = mesh(new THREE.IcosahedronGeometry(0.16, 0), face);
    hand.position.y = -1.22;
    pivot.add(arm, hand);
    pivot.rotation.set(-0.9, 0, s * 0.2);
    g.add(pivot);
    arms.push(pivot);
  }
  return { g, head, arms };
}

/** Comptoir en bois avec liseré doré, face au public. */
function counter(scene: THREE.Scene, wood: number, top: number) {
  const body = mesh(new THREE.BoxGeometry(16, 1.1, 1.2), mat(wood, { roughness: 0.55 }));
  body.position.set(0, 0.55, 0);
  const plank = mesh(new THREE.BoxGeometry(16.2, 0.12, 1.5), mat(top, { roughness: 0.4 }));
  plank.position.set(0, 1.16, -0.05);
  const trim = mesh(new THREE.BoxGeometry(16.2, 0.06, 0.06), gold());
  trim.position.set(0, 1.1, 0.72);
  scene.add(body, plank, trim);
  for (let x = -7; x <= 7; x += 2) {
    const p = mesh(new THREE.BoxGeometry(1.6, 0.7, 0.04), mat(wood * 0 + 0x3f220e));
    p.position.set(x, 0.55, 0.62);
    scene.add(p);
  }
}

/** Mur du fond avec panneaux. */
function backWall(scene: THREE.Scene, color: number, z: number) {
  const w = mesh(new THREE.PlaneGeometry(30, 12), mat(color, { roughness: 0.9 }), false);
  w.position.set(0, 4, z);
  w.receiveShadow = true;
  scene.add(w);
  const floor = mesh(new THREE.PlaneGeometry(30, 20), mat(0x120608, { roughness: 1 }), false);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, -0.01, z + 8);
  floor.receiveShadow = true;
  scene.add(floor);
}

function signTexture(text: string, color: string, glow: string, w = 1024, h = 256) {
  return canvasTexture(w, h, (g) => {
    g.fillStyle = '#14060a';
    g.fillRect(0, 0, w, h);
    g.font = `${h * 0.55}px Righteous, Trebuchet MS, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.shadowColor = glow;
    g.shadowBlur = 30;
    g.fillStyle = color;
    g.fillText(text, w / 2, h / 2 + 6);
  });
}

// ------------------------------------------------------------------------ décor commun
/** Panneau plat avec texture dessinée (affiches, horloge, tapis…). */
function texPlane(w: number, h: number, draw: (g: CanvasRenderingContext2D, W: number, H: number) => void, basic = false) {
  const W = Math.round(w * 200);
  const H = Math.round(h * 200);
  const t = canvasTexture(W, H, (g) => draw(g, W, H));
  const m = basic ? new THREE.MeshBasicMaterial({ map: t }) : new THREE.MeshStandardMaterial({ map: t, roughness: 0.8 });
  return mesh(new THREE.PlaneGeometry(w, h), m, false);
}
const FONT = 'Righteous, Trebuchet MS, sans-serif';

/** Pile de jetons. */
function chipTower(n: number, color: number, r = 0.22) {
  const g = new THREE.Group();
  const geo = new THREE.CylinderGeometry(r, r, 0.07, 12);
  const m = mat(color, { roughness: 0.4 });
  const edge = mat(0xffffff, { roughness: 0.5 });
  for (let k = 0; k < n; k++) {
    const c = mesh(geo, k % 3 === 1 ? edge : m);
    c.position.set((Math.random() - 0.5) * 0.02, k * 0.072 + 0.035, (Math.random() - 0.5) * 0.02);
    c.rotation.y = k;
    g.add(c);
  }
  return g;
}

/** Tabouret de bar : assise en cuir, pied chromé, repose-pieds. */
function barStool(seat = 0x8c1027) {
  const g = new THREE.Group();
  const chrome = mat(0xd8dee4, { metalness: 0.8, roughness: 0.25 });
  const top = mesh(new THREE.CylinderGeometry(0.42, 0.38, 0.18, 12), mat(seat, { roughness: 0.45 }));
  top.position.y = 1.3;
  const pole = mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.2, 8), chrome);
  pole.position.y = 0.65;
  const ring = mesh(new THREE.TorusGeometry(0.3, 0.03, 5, 14), chrome);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.5;
  const base = mesh(new THREE.CylinderGeometry(0.4, 0.45, 0.06, 12), chrome);
  base.position.y = 0.03;
  g.add(top, pole, ring, base);
  return g;
}

/** Suspension au-dessus d'une table (abat-jour + lumière chaude). */
function pendant(scene: THREE.Scene, x: number, y: number, z: number, color = 0x1f5a3a) {
  const cord = mesh(new THREE.CylinderGeometry(0.015, 0.015, 3, 4), mat(0x111111), false);
  cord.position.set(x, y + 1.6, z);
  const shade = mesh(new THREE.ConeGeometry(0.55, 0.45, 10, 1, true), mat(color, { side: THREE.DoubleSide, emissive: 0x332200, emissiveIntensity: 0.3 }), false);
  shade.position.set(x, y, z);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshBasicMaterial({ color: 0xfff1c0 }));
  bulb.position.set(x, y - 0.2, z);
  const light = new THREE.PointLight(0xffd9a0, 10, 6, 1.6);
  light.position.set(x, y - 0.35, z);
  scene.add(cord, shade, bulb, light);
}

/** Machine à sous du décor (écran qui clignote). */
function slotMachine(color: number) {
  const g = new THREE.Group();
  const body = mesh(new THREE.BoxGeometry(1.1, 2.1, 0.8), mat(color, { roughness: 0.4 }));
  body.position.y = 1.05;
  const top = mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.8, 10, 1, false, 0, Math.PI), gold());
  top.rotation.set(Math.PI / 2, 0, Math.PI / 2);
  top.rotation.set(0, 0, 0);
  top.rotation.x = Math.PI / 2;
  top.rotation.z = Math.PI / 2;
  top.position.y = 2.1;
  const screenMat = new THREE.MeshBasicMaterial({ color: 0xffe17a });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.45), screenMat);
  screen.position.set(0, 1.45, 0.41);
  const tray = mesh(new THREE.BoxGeometry(0.9, 0.12, 0.25), gold());
  tray.position.set(0, 0.55, 0.45);
  g.add(body, top, screen, tray);
  return { g, screenMat };
}

/** Chaise de table de jeu. */
function chair(color = 0x6a0f22) {
  const g = new THREE.Group();
  const wood = mat(0x3a1f0e);
  const seat = mesh(new THREE.BoxGeometry(0.6, 0.12, 0.6), mat(color));
  seat.position.y = 0.6;
  const back = mesh(new THREE.BoxGeometry(0.6, 0.7, 0.1), mat(color));
  back.position.set(0, 1.0, -0.28);
  g.add(seat, back);
  for (const [x, z] of [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]]) {
    const l = mesh(new THREE.BoxGeometry(0.06, 0.6, 0.06), wood);
    l.position.set(x, 0.3, z);
    g.add(l);
  }
  return g;
}

/** Table de roulette ou de cartes en fond de salle. */
function gameTable(kind: 'roulette' | 'cards') {
  const g = new THREE.Group();
  const felt = mat(0x0b5a33, { roughness: 1 });
  const rim = mat(0x5a2a0f, { roughness: 0.5 });
  if (kind === 'roulette') {
    const top = mesh(new THREE.BoxGeometry(3.2, 0.14, 1.6), felt);
    top.position.y = 0.95;
    const edge = mesh(new THREE.BoxGeometry(3.4, 0.16, 1.8), rim);
    edge.position.y = 0.9;
    const wheel = mesh(new THREE.CylinderGeometry(0.5, 0.56, 0.2, 18), mat(0x6e3512));
    wheel.position.set(-1.05, 1.1, 0);
    const rotor = mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.04, 18), mat(0xc8102e));
    rotor.position.set(-1.05, 1.21, 0);
    const turret = mesh(new THREE.ConeGeometry(0.08, 0.2, 6), gold());
    turret.position.set(-1.05, 1.32, 0);
    g.add(edge, top, wheel, rotor, turret);
    for (let i = 0; i < 6; i++) {
      const t = chipTower(3 + (i % 3), [0xe0354f, 0x2b8cff, 0xe8c56a][i % 3], 0.1);
      t.position.set(-0.2 + (i % 3) * 0.5, 1.02, -0.3 + Math.floor(i / 3) * 0.55);
      g.add(t);
    }
  } else {
    const shape = new THREE.Shape();
    shape.absellipse(0, 0, 1.7, 1.0, Math.PI, 0, true);
    shape.lineTo(-1.7, 0);
    const top = mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.14, bevelEnabled: false, curveSegments: 16 }), felt);
    top.rotation.x = -Math.PI / 2;
    top.position.y = 0.88;
    g.add(top);
    for (let i = 0; i < 4; i++) {
      const card = mesh(new THREE.BoxGeometry(0.22, 0.01, 0.32), mat(0xfffaf0));
      card.position.set(-0.9 + i * 0.6, 1.03, 0.55 + Math.sin(i) * 0.1);
      card.rotation.y = (i - 1.5) * 0.3;
      g.add(card);
    }
  }
  const foot = mesh(new THREE.CylinderGeometry(0.25, 0.4, 0.85, 8), rim);
  foot.position.y = 0.42;
  g.add(foot);
  return g;
}

// ======================================================================== Le Guichet 3D
const CHIP_HEX = [0xe0354f, 0x2b8cff, 0x3fd68c, 0xe8c56a, 0x161616];

export class Guichet3DScene extends GuichetScene {
  view3d: View3D;
  croupier3 = makePerson({ suit: 0x151515, hair: 0x1c1c1c, tie: 0x8c1027, vest: 0x8c1027 });
  bulbs: THREE.MeshStandardMaterial[] = [];
  stacks3: THREE.Group[] = [];
  bills3 = new THREE.Group();
  shards = new Shards();
  boom = '';

  constructor(ctx: Ctx, hud: HTMLDivElement) {
    super(ctx, hud);
    this.view3d = makeView({ x: 0, y: 0, w: 1600, h: 900 }, 38);
    const { scene, camera } = this.view3d;
    camera.position.set(0, 3.1, 8.2);
    camera.lookAt(0, 2.05, -1);
    casinoLights(scene, { size: 8, key: new THREE.Vector3(3, 9, 6) });
    const lamp = new THREE.PointLight(0xffe0a0, 25, 12, 1.6);
    lamp.position.set(0, 4.6, -0.5);
    scene.add(lamp);
    backWall(scene, 0x2a0d14, -3.2);
    for (let x = -10; x <= 10; x += 2.4) {
      const pnl = mesh(new THREE.BoxGeometry(1.9, 3.2, 0.08), mat(0x3a1420), false);
      pnl.position.set(x, 3.3, -3.15);
      scene.add(pnl);
    }
    this.buildCashierDecor(scene);
    this.croupier3.g.position.set(0, 0.45, -1.6);
    scene.add(this.croupier3.g);
    counter(scene, 0x5a3418, 0x8a5a2b);
    // guichet : barreaux dorés de part et d'autre de l'ouverture
    for (const side of [-1, 1]) {
      for (let k = 0; k < 6; k++) {
        const bar = mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.3, 6), gold());
        bar.position.set(side * (1.9 + k * 0.32), 2.4, 0.2);
        scene.add(bar);
      }
    }
    const lintel = mesh(new THREE.BoxGeometry(7.6, 0.14, 0.14), gold());
    lintel.position.set(0, 3.56, 0.2);
    scene.add(lintel);
    // piles de jetons
    const chipGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.08, 12);
    for (let i = 0; i < 6; i++) {
      const st = new THREE.Group();
      const n = 3 + ((i * 5) % 6);
      const m = mat(CHIP_HEX[i % CHIP_HEX.length], { roughness: 0.4 });
      for (let k = 0; k < n; k++) {
        const c = mesh(chipGeo, m);
        c.position.y = k * 0.085;
        c.rotation.y = k * 0.4;
        st.add(c);
      }
      st.visible = false;
      this.stacks3.push(st);
      scene.add(st);
    }
    scene.add(this.bills3, this.shards.group);
  }

  protected drawStage() {}

  /** Enseigne CAISSE suspendue au-dessus du guichet, comptoir arrière, affiches, coffre, piles de jetons. */
  private buildCashierDecor(scene: THREE.Scene) {
    // enseigne suspendue par deux chaînettes, entourée d'ampoules
    const sign = mesh(new THREE.BoxGeometry(3.4, 0.85, 0.14), [mat(0x14060a), mat(0x14060a), mat(0x14060a), mat(0x14060a), new THREE.MeshBasicMaterial({ map: signTexture('CAISSE', '#ffe17a', '#ffb000') }), mat(0x14060a)], false);
    sign.position.set(0, 4.25, 0.2);
    scene.add(sign);
    const frame = mesh(new THREE.BoxGeometry(3.56, 1.0, 0.1), gold(), false);
    frame.position.set(0, 4.25, 0.12);
    scene.add(frame);
    for (const x of [-1.4, 1.4]) {
      const chain = mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.6, 4), gold(), false);
      chain.position.set(x, 5.45, 0.2);
      scene.add(chain);
    }
    const bulbGeo = new THREE.IcosahedronGeometry(0.06, 0);
    for (let i = 0; i < 18; i++) {
      const u = i / 18;
      const x = u < 0.5 ? -1.65 + u * 2 * 3.3 : 1.65 - (u - 0.5) * 2 * 3.3;
      const y = u < 0.5 ? 4.72 : 3.78;
      const m = new THREE.MeshStandardMaterial({ color: 0xfff1c0, emissive: 0xffc04a, emissiveIntensity: 1 });
      const b = mesh(bulbGeo, m, false);
      b.position.set(x, y, 0.3);
      scene.add(b);
      this.bulbs.push(m);
    }
    // comptoir arrière du caissier
    const desk = mesh(new THREE.BoxGeometry(12, 1.15, 0.8), mat(0x4a2812, { roughness: 0.55 }));
    desk.position.set(0, 0.575, -2.7);
    const deskTop = mesh(new THREE.BoxGeometry(12.2, 0.08, 0.95), mat(0x8a5a2b, { roughness: 0.4 }));
    deskTop.position.set(0, 1.19, -2.7);
    scene.add(desk, deskTop);
    // grosses piles de jetons, rack à jetons
    const cols = [0xe0354f, 0x2b8cff, 0x3fd68c, 0xe8c56a, 0x161616, 0x6b46c1];
    [-5.2, -4.6, -4.0, -3.4, 3.4, 4.0, 4.6].forEach((x, i) => {
      for (let k = 0; k < 2; k++) {
        const t = chipTower(8 + ((i * 7 + k * 3) % 9), cols[(i + k) % cols.length]);
        t.position.set(x + k * 0.05, 1.23, -2.55 - k * 0.3);
        scene.add(t);
      }
    });
    const rack = mesh(new THREE.BoxGeometry(1.6, 0.18, 0.6), mat(0x2a1a0e));
    rack.position.set(-2.1, 1.32, -2.65);
    scene.add(rack);
    for (let r = 0; r < 5; r++) {
      const row = mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.45, 10), mat(cols[r], { roughness: 0.4 }));
      row.rotation.z = Math.PI / 2;
      row.position.set(-2.1, 1.43, -2.85 + r * 0.1);
      scene.add(row);
    }
    // papiers, stylo, tampon
    [[-1.0, -2.6, 0.2], [-0.6, -2.75, -0.3], [1.0, -2.6, 0.5]].forEach(([x, z, r]) => {
      const paper = mesh(new THREE.BoxGeometry(0.5, 0.01, 0.68), mat(0xf5efe0, { roughness: 1 }), false);
      paper.position.set(x, 1.24, z);
      paper.rotation.y = r;
      scene.add(paper);
    });
    const pen = mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.45, 6), gold());
    pen.rotation.set(0, 0.6, Math.PI / 2);
    pen.position.set(-0.85, 1.27, -2.6);
    const stamp = mesh(new THREE.CylinderGeometry(0.08, 0.12, 0.25, 8), mat(0x8c1027));
    stamp.position.set(1.6, 1.36, -2.6);
    scene.add(pen, stamp);
    // caisse enregistreuse
    const reg = mesh(new THREE.BoxGeometry(1.0, 0.5, 0.6), mat(0x2b2b2b, { roughness: 0.4 }));
    reg.position.set(2.4, 1.48, -2.65);
    const regScreen = mesh(new THREE.BoxGeometry(0.6, 0.32, 0.06), mat(0x3fd68c, { emissive: 0x1a5a3a, emissiveIntensity: 0.8 }));
    regScreen.position.set(2.4, 1.92, -2.55);
    regScreen.rotation.x = -0.3;
    scene.add(reg, regScreen);
    // lampe de banquier verte
    const lampBase = mesh(new THREE.CylinderGeometry(0.15, 0.18, 0.08, 8), gold());
    lampBase.position.set(-3.2, 1.27, -2.9);
    const lampStem = mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.5, 6), gold());
    lampStem.position.set(-3.2, 1.52, -2.9);
    const lampShade = mesh(new THREE.CylinderGeometry(0.12, 0.3, 0.2, 8, 1, true), mat(0x1f6b4a, { side: THREE.DoubleSide, emissive: 0x0a3a20, emissiveIntensity: 0.6 }));
    lampShade.position.set(-3.2, 1.8, -2.85);
    const lampLight = new THREE.PointLight(0xfff0c0, 6, 4, 1.5);
    lampLight.position.set(-3.2, 1.65, -2.7);
    scene.add(lampBase, lampStem, lampShade, lampLight);
    // coffre-fort
    const safe = mesh(new THREE.BoxGeometry(1.4, 1.6, 1.0), mat(0x3a3f45, { metalness: 0.5, roughness: 0.4 }));
    safe.position.set(6.6, 0.8, -2.5);
    const dial = mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.08, 14), gold());
    dial.rotation.x = Math.PI / 2;
    dial.position.set(6.6, 0.95, -1.97);
    const handle = mesh(new THREE.BoxGeometry(0.06, 0.5, 0.08), gold());
    handle.position.set(6.95, 0.8, -1.97);
    scene.add(safe, dial, handle);
    // affiches au mur
    const poster = (x: number, y: number, w: number, h: number, draw: (g: CanvasRenderingContext2D, W: number, H: number) => void) => {
      const pl = texPlane(w, h, draw);
      pl.position.set(x, y, -3.0);
      const fr = mesh(new THREE.BoxGeometry(w + 0.12, h + 0.12, 0.05), gold(), false);
      fr.position.set(x, y, -3.04);
      scene.add(fr, pl);
    };
    poster(-5.3, 3.1, 1.8, 2.2, (g, W, H) => {
      g.fillStyle = '#f3e6c8';
      g.fillRect(0, 0, W, H);
      g.fillStyle = '#8c1027';
      g.font = `${W * 0.13}px ${FONT}`;
      g.textAlign = 'center';
      g.fillText('TAUX DU JOUR', W / 2, H * 0.14);
      g.font = `${W * 0.085}px ${FONT}`;
      g.fillStyle = '#2a1500';
      ['1 jeton rouge … 5 €', '1 jeton bleu … 10 €', '1 jeton vert … 25 €', '1 jeton or … 100 €', '1 jeton noir … 500 €'].forEach((l, i) => g.fillText(l, W / 2, H * (0.3 + i * 0.13)));
    });
    poster(5.4, 3.2, 1.7, 2.2, (g, W, H) => {
      const grd = g.createLinearGradient(0, 0, 0, H);
      grd.addColorStop(0, '#8c1027');
      grd.addColorStop(1, '#2a0510');
      g.fillStyle = grd;
      g.fillRect(0, 0, W, H);
      g.fillStyle = '#ffe17a';
      g.textAlign = 'center';
      g.font = `${W * 0.26}px ${FONT}`;
      g.fillText('777', W / 2, H * 0.42);
      g.font = `${W * 0.12}px ${FONT}`;
      g.fillText('JACKPOT', W / 2, H * 0.6);
      g.font = `${W * 0.07}px ${FONT}`;
      g.fillStyle = '#f3e6c8';
      g.fillText('Ce soir au Casinholic', W / 2, H * 0.78);
    });
    poster(-3.2, 4.6, 1.0, 1.2, (g, W, H) => {
      g.fillStyle = '#1f3a5a';
      g.fillRect(0, 0, W, H);
      g.fillStyle = '#fff';
      g.textAlign = 'center';
      g.font = `${W * 0.13}px ${FONT}`;
      g.fillText('INTERDIT', W / 2, H * 0.3);
      g.fillText('AUX', W / 2, H * 0.45);
      g.fillText('TRICHEURS', W / 2, H * 0.6);
      g.font = `${W * 0.3}px sans-serif`;
      g.fillText('🚫', W / 2, H * 0.9);
    });
    // horloge
    const clock = texPlane(0.9, 0.9, (g, W) => {
      g.fillStyle = '#f5efe0';
      g.beginPath();
      g.arc(W / 2, W / 2, W / 2 - 4, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#2a1500';
      g.lineWidth = 8;
      g.stroke();
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(W / 2, W / 2);
      g.lineTo(W / 2, W * 0.16);
      g.moveTo(W / 2, W / 2);
      g.lineTo(W * 0.74, W * 0.62);
      g.stroke();
    });
    (clock.material as THREE.MeshStandardMaterial).transparent = true;
    clock.position.set(7.0, 4.4, -3.0);
    scene.add(clock);
    // sonnette sur le comptoir côté joueurs
    const bell = mesh(new THREE.SphereGeometry(0.16, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), gold());
    bell.position.set(3.2, 1.22, 0.35);
    const bellBase = mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.04, 10), mat(0x2a1a0e));
    bellBase.position.set(3.2, 1.22, 0.35);
    scene.add(bell, bellBase);
  }

  protected bubbleAt() {
    if (!this.view3d) return super.bubbleAt();
    const p = Stage3D.project(this.view3d, this.croupier3.head.getWorldPosition(new THREE.Vector3()));
    return { x: p.x + 360, y: Math.max(20, p.y - 170) };
  }

  protected onResult(g: any) {
    super.onResult(g);
    this.bills3.clear();
    if (!g.winner) return;
    let x = -2;
    for (const v of [50, 20, 10, 5, 2, 1]) {
      if (g.target < v) continue;
      const tex = canvasTexture(256, 128, (c) => {
        c.fillStyle = ({ 1: '#8fb8a0', 2: '#c9a86a', 5: '#7aa6d6', 10: '#d6857a', 20: '#9b8fd6', 50: '#e0b84a' } as any)[v];
        c.fillRect(0, 0, 256, 128);
        // mêmes détails que les billets HTML (quick-html.ts) : guillochis, rosace, médaillon ♣, valeur dans le coin
        c.lineWidth = 1;
        c.strokeStyle = 'rgba(255,255,255,.12)';
        for (let k = -128; k < 256; k += 8) { c.beginPath(); c.moveTo(k, 128); c.lineTo(k + 74, 0); c.stroke(); }
        c.strokeStyle = 'rgba(0,0,0,.08)';
        for (let k = 0; k < 384; k += 8) { c.beginPath(); c.moveTo(k, 128); c.lineTo(k - 74, 0); c.stroke(); }
        c.strokeStyle = 'rgba(0,0,0,.1)';
        for (let rr = 6; rr < 60; rr += 6) { c.beginPath(); c.arc(205, 64, rr, 0, Math.PI * 2); c.stroke(); }
        c.fillStyle = 'rgba(255,255,255,.3)';
        c.beginPath(); c.ellipse(52, 64, 28, 38, 0, 0, Math.PI * 2); c.fill();
        c.strokeStyle = 'rgba(255,255,255,.45)'; c.lineWidth = 2; c.stroke();
        c.fillStyle = 'rgba(0,0,0,.16)';
        c.font = '40px serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText('♣', 52, 66);
        c.fillStyle = 'rgba(29,20,6,.7)';
        c.font = '22px Righteous, sans-serif'; c.textAlign = 'right';
        c.fillText(String(v), 234, 26);
        c.strokeStyle = 'rgba(255,255,255,.6)';
        c.lineWidth = 8;
        c.strokeRect(8, 8, 240, 112);
        c.fillStyle = '#1d1406';
        c.font = '64px Righteous, sans-serif';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(`${v} €`, 128, 68);
      });
      const b = mesh(new THREE.BoxGeometry(0.9, 0.02, 0.45), [mat(0xeeeeee), mat(0xeeeeee), new THREE.MeshStandardMaterial({ map: tex }), mat(0xeeeeee), mat(0xeeeeee), mat(0xeeeeee)]);
      b.position.set(x, 1.24, 0.35);
      b.rotation.y = (Math.random() - 0.5) * 0.5;
      this.bills3.add(b);
      x += 0.8;
    }
  }

  protected animate(st: number, dt: number) {
    const c = this.croupier3;
    // le croupier se penche pour pousser les jetons, puis attend en balançant la tête
    const lean = st < 1.6 ? Math.sin(clamp01(st / 1.6) * Math.PI) : 0;
    c.g.rotation.x = lean * 0.25;
    c.arms.forEach((a, i) => (a.rotation.x = -0.9 - lean * 0.7 + (i ? 0 : Math.sin(this.t * 2) * 0.05)));
    c.head.rotation.y = Math.sin(this.t * 0.7) * 0.25;
    const happy = this.phase === 'result' && this.g?.winner;
    c.g.position.y = 0.45 + (happy ? Math.abs(Math.sin(this.t * 7)) * 0.08 : 0);
    this.stacks3.forEach((s, i) => {
      const u = ease.outCubic(clamp01((st - 0.2 - i * 0.12) / 0.5));
      s.visible = u > 0;
      s.position.set(lerp(0, -2.5 + i, u), 1.22, lerp(-1, 0.1 + (i % 2) * 0.25, u));
    });
    this.bulbs.forEach((m, i) => (m.emissiveIntensity = Math.sin(this.t * (happy ? 12 : 3) + i * 0.8) > 0 ? 1.4 : 0.2));
    const key = `${this.round}-${this.phase}`;
    if (happy && this.boom !== key) {
      this.boom = key;
      this.shards.burst(new THREE.Vector3(0, 2, 0.4), { count: 80, speed: [2, 5], gravity: 6, life: [0.8, 1.6] });
    }
    this.shards.update(dt);
  }

  destroy() {
    super.destroy();
    disposeTree(this.view3d.scene);
    this.shards.dispose();
  }
}

// ======================================================================== Le Bar 3D
const LOOKS3 = [
  { suit: 0x2b6cb0, hair: 0x8a4a1c },
  { suit: 0xc05621, hair: 0x1c1c1c, hat: 0x3a2a1a },
  { suit: 0x6b46c1, hair: 0xf2c230 },
  { suit: 0x2f855a, hair: 0xd9d9d9 },
  { suit: 0xb83280, hair: 0x3b2410 },
  { suit: 0x4a5568, hair: 0xc05621, hat: 0x111111 },
];

export class Bar3DScene extends BarScene {
  view3d: View3D;
  cust: ReturnType<typeof makePerson> | null = null;
  patrons: ReturnType<typeof makePerson>[] = [];
  screens: THREE.MeshBasicMaterial[] = [];
  glass3 = new THREE.Group();
  layers3 = new THREE.Group();
  shards = new Shards();
  boom = '';

  constructor(ctx: Ctx, hud: HTMLDivElement) {
    super(ctx, hud);
    this.view3d = makeView({ x: 0, y: 0, w: 1600, h: 900 }, 38);
    const { scene, camera } = this.view3d;
    camera.position.set(0, 3.0, 8.2);
    camera.lookAt(0, 2.0, -1);
    casinoLights(scene, { size: 8, key: new THREE.Vector3(-3, 9, 6) });
    const pink = new THREE.PointLight(0xff4d8d, 18, 14, 1.5);
    pink.position.set(4, 4.5, -2);
    scene.add(pink);
    // la salle s'étend derrière le client : tables de jeu, machines à sous, clients attablés
    scene.fog = new THREE.Fog(0x1a0f24, 9, 24);
    backWall(scene, 0x1a0f24, -9);
    this.buildRoom(scene);
    // fenêtre de nuit
    const win = mesh(new THREE.PlaneGeometry(3.4, 2.4), new THREE.MeshBasicMaterial({ map: canvasTexture(512, 360, (g) => {
      g.fillStyle = '#0b1a3a';
      g.fillRect(0, 0, 512, 360);
      for (let i = 0; i < 80; i++) {
        g.fillStyle = `rgba(255,255,255,${Math.random()})`;
        g.fillRect(Math.random() * 512, Math.random() * 360, 2, 2);
      }
      g.fillStyle = '#f6e7a1';
      g.beginPath();
      g.arc(400, 80, 34, 0, Math.PI * 2);
      g.fill();
    }) }), false);
    win.position.set(-6.5, 4.2, -8.9);
    const frame = mesh(new THREE.BoxGeometry(3.7, 2.7, 0.1), mat(0x3a2a1a), false);
    frame.position.set(-6.5, 4.2, -8.97);
    scene.add(frame, win);
    const neon = mesh(new THREE.PlaneGeometry(4.2, 1.05), new THREE.MeshBasicMaterial({ map: signTexture('COCKTAILS', '#ffb3cf', '#ff4d8d') }), false);
    neon.position.set(0.5, 5.4, -8.9);
    neon.scale.setScalar(1.3);
    scene.add(neon);
    counter(scene, 0x24170e, 0x3a2a1a);
    // bouteilles du barman, au premier plan (rail)
    BOTTLES.forEach((b, i) => {
      const grp = new THREE.Group();
      const m = new THREE.MeshStandardMaterial({ color: b.color, roughness: 0.25, metalness: 0.1, transparent: b.id === 'vodka', opacity: b.id === 'vodka' ? 0.7 : 1, flatShading: true });
      const body = mesh(new THREE.CylinderGeometry(0.26, 0.28, 0.9, 8), m);
      body.position.y = 0.45;
      const shoulder = mesh(new THREE.CylinderGeometry(0.09, 0.26, 0.25, 8), m);
      shoulder.position.y = 1.02;
      const neck = mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.35, 6), m);
      neck.position.y = 1.3;
      const label = mesh(new THREE.CylinderGeometry(0.275, 0.285, 0.3, 8, 1, true), mat(0xfdf6e3));
      label.position.y = 0.45;
      grp.add(body, shoulder, neck, label);
      grp.position.set(-5.2 + i * 2.08, 0.25, 1.25);
      grp.scale.setScalar(0.85);
      scene.add(grp);
    });
    // verre posé sur le comptoir devant le client (il se remplit quand quelqu'un a servi le cocktail)
    const glassMat = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.25, roughness: 0.1, side: THREE.DoubleSide });
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.36, 1.5, 12, 1, true), glassMat);
    cup.position.y = 0.75;
    const base = mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.06, 12), new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.4 }), false);
    this.glass3.add(cup, base, this.layers3);
    this.glass3.position.set(-1.5, 1.22, -0.25);
    scene.add(this.glass3, this.shards.group);
    this.buildBarmanSide(scene);
  }

  /** Côté client : tabourets ; au fond : tables de casino, machines à sous, joueurs attablés, suspensions. */
  private buildRoom(scene: THREE.Scene) {
    // moquette de casino
    const carpet = texPlane(30, 9.4, (g, W, H) => {
      g.fillStyle = '#3a0d1e';
      g.fillRect(0, 0, W, H);
      for (let y = 0; y < H; y += 60)
        for (let x = (y / 60) % 2 ? 30 : 0; x < W; x += 60) {
          g.fillStyle = (x + y) % 120 ? '#5a1a2e' : '#2a0814';
          g.beginPath();
          g.arc(x, y, 14, 0, Math.PI * 2);
          g.fill();
          g.strokeStyle = 'rgba(232,197,106,.35)';
          g.lineWidth = 3;
          g.stroke();
        }
    });
    carpet.rotation.x = -Math.PI / 2;
    carpet.position.set(0, 0.005, -4.4); // seulement côté salle, pas derrière le comptoir
    carpet.receiveShadow = true;
    scene.add(carpet);
    // tabourets de bar, côté client, alignés le long du comptoir
    for (const x of [-6.2, -4.2, -2.6, 2.6, 4.2, 6.2]) {
      const st = barStool(x < 0 ? 0x8c1027 : 0x6a0f22);
      st.position.set(x, 0, -1.0);
      scene.add(st);
    }
    // tables de jeu au fond
    const rl = gameTable('roulette');
    rl.position.set(-4.4, 0, -5.6);
    rl.rotation.y = 0.15;
    const bj = gameTable('cards');
    bj.position.set(4.2, 0, -5.4);
    bj.rotation.y = -0.2 + Math.PI;
    scene.add(rl, bj);
    for (const [x, z, r] of [[-5.6, -4.5, 0.4], [-3.0, -4.6, -0.3], [3.0, -4.4, 0.4], [4.4, -4.1, 0], [5.8, -4.5, -0.4]] as [number, number, number][]) {
      const c = chair();
      c.position.set(x, 0, z);
      c.rotation.y = Math.PI + r;
      scene.add(c);
    }
    // quelques joueurs attablés
    const pals = [{ suit: 0x2f855a, hair: 0x3b2410 }, { suit: 0x6b46c1, hair: 0xd9d9d9, hat: 0x111111 }, { suit: 0xc05621, hair: 0x1c1c1c }];
    [[-3.0, -4.7], [4.4, -4.2], [-5.6, -4.6]].forEach(([x, z], i) => {
      const p = makePerson(pals[i]);
      p.g.scale.setScalar(0.52);
      p.g.position.set(x, 0.5, z);
      p.g.rotation.y = Math.PI;
      this.patrons.push(p);
      scene.add(p.g);
    });
    // croupier de la table de cartes
    const dealer = makePerson({ suit: 0x151515, hair: 0x1c1c1c, tie: 0x8c1027, vest: 0x8c1027 });
    dealer.g.scale.setScalar(0.62);
    dealer.g.position.set(4.2, 0.4, -6.5);
    this.patrons.push(dealer);
    scene.add(dealer.g);
    pendant(scene, -4.4, 3.4, -5.6);
    pendant(scene, 4.2, 3.4, -5.4);
    // rangée de machines à sous contre le mur du fond
    [0x8c1027, 0x2b6cb0, 0x6b46c1, 0x2f855a, 0x8c1027, 0xc05621].forEach((c, i) => {
      const m = slotMachine(c);
      m.g.position.set(-5 + i * 2, 0, -8.4);
      this.screens.push(m.screenMat);
      scene.add(m.g);
    });
    // plantes en pot dans les coins
    for (const x of [-9, 9]) {
      const pot = mesh(new THREE.CylinderGeometry(0.4, 0.3, 0.7, 8), gold());
      pot.position.set(x, 0.35, -3.5);
      const leaves = mesh(new THREE.IcosahedronGeometry(0.9, 0), mat(0x1f6b3a));
      leaves.scale.set(0.8, 1.4, 0.8);
      leaves.position.set(x, 1.7, -3.5);
      scene.add(pot, leaves);
    }
  }

  /** Côté barman, au premier plan : shaker, planche à citrons, verres empilés, tapis de bar. */
  private buildBarmanSide(scene: THREE.Scene) {
    const steel = mat(0xd8dee4, { metalness: 0.85, roughness: 0.25 });
    const shaker = new THREE.Group();
    const sBody = mesh(new THREE.CylinderGeometry(0.2, 0.16, 0.6, 10), steel);
    sBody.position.y = 0.3;
    const sCap = mesh(new THREE.CylinderGeometry(0.12, 0.2, 0.2, 10), steel);
    sCap.position.y = 0.7;
    const sTop = mesh(new THREE.CylinderGeometry(0.05, 0.12, 0.12, 8), steel);
    sTop.position.y = 0.86;
    shaker.add(sBody, sCap, sTop);
    shaker.position.set(2.2, 1.22, 0.3);
    scene.add(shaker);
    const board = mesh(new THREE.BoxGeometry(1.0, 0.06, 0.55), mat(0x8a5a2b));
    board.position.set(4.0, 1.25, 0.3);
    scene.add(board);
    for (let i = 0; i < 4; i++) {
      const lime = mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.04, 10), mat(i % 2 ? 0x8fd14f : 0xffd84a));
      lime.position.set(3.7 + i * 0.2, 1.3, 0.25 + (i % 2) * 0.12);
      lime.rotation.set(0.2, 0, 0.1);
      scene.add(lime);
    }
    const knife = mesh(new THREE.BoxGeometry(0.5, 0.02, 0.06), steel);
    knife.position.set(4.1, 1.3, 0.48);
    knife.rotation.y = 0.3;
    scene.add(knife);
    const glassM = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.3, roughness: 0.1 });
    for (let k = 0; k < 3; k++) {
      for (let j = 0; j < 3 - k; j++) {
        const gl = mesh(new THREE.CylinderGeometry(0.14, 0.12, 0.3, 8), glassM, false);
        gl.position.set(-4.0 + j * 0.3 + k * 0.15, 1.37 + k * 0.3, 0.3);
        scene.add(gl);
      }
    }
    const mat2 = mesh(new THREE.BoxGeometry(2.0, 0.03, 0.5), mat(0x161616, { roughness: 1 }), false);
    mat2.position.set(2.8, 1.235, 0.3);
    scene.add(mat2);
  }

  protected drawStage() {}

  protected onNewRound(g: any) {
    super.onNewRound(g);
    if (!this.view3d) return;
    if (this.cust) {
      this.view3d.scene.remove(this.cust.g);
      disposeTree(this.cust.g);
    }
    this.cust = makePerson(LOOKS3[(g.look ?? 0) % LOOKS3.length]);
    this.cust.g.position.set(8, 0.4, -1.6);
    this.view3d.scene.add(this.cust.g);
    this.layers3.clear();
  }

  protected onResult(g: any) {
    super.onResult(g);
    if (!this.view3d || !g.winner) return;
    this.layers3.clear();
    const n = g.target.length;
    const h = 1.34 / n;
    g.target.forEach((id: string, i: number) => {
      const r0 = 0.36 + ((i * h) / 1.5) * 0.06;
      const l = mesh(new THREE.CylinderGeometry(r0 + (h / 1.5) * 0.06 - 0.02, r0 - 0.02, h, 12), mat(bottle(id)!.glass, { roughness: 0.3, transparent: id === 'vodka', opacity: id === 'vodka' ? 0.6 : 1 }), false);
      l.position.y = 0.06 + h * (i + 0.5);
      l.scale.y = 0.001;
      (l as any).delay = i * 0.18;
      this.layers3.add(l);
    });
    (this.layers3 as any).t0 = performance.now();
  }

  protected bubbleAt() {
    if (!this.view3d || !this.cust) return super.bubbleAt();
    const p = Stage3D.project(this.view3d, this.cust.head.getWorldPosition(new THREE.Vector3()));
    return { x: p.x + 260, y: Math.max(20, p.y - 300) };
  }

  protected animate(st: number, dt: number) {
    if (!this.cust) return;
    const u = ease.outCubic(clamp01(st / 1.4));
    const c = this.cust;
    const walking = u < 1;
    const happy = this.phase === 'result' && this.g?.winner;
    c.g.position.x = lerp(8, 0, u);
    c.g.position.y = 0.4 + (walking ? Math.abs(Math.sin(st * 11)) * 0.12 : 0) + (happy ? Math.abs(Math.sin(this.t * 8)) * 0.15 : 0);
    c.g.rotation.y = walking ? -0.5 : Math.sin(this.t * 0.8) * 0.1;
    c.arms.forEach((a, i) => (a.rotation.x = happy ? -2.6 + Math.sin(this.t * 10 + i) * 0.3 : -0.9 + (walking ? Math.sin(st * 11 + i * Math.PI) * 0.4 : 0)));
    // la salle vit : machines à sous qui clignotent, joueurs qui hochent la tête
    this.screens.forEach((m, i) => m.color.setHSL((this.t * 0.15 + i * 0.17) % 1, 0.8, Math.sin(this.t * 3 + i) > 0.6 ? 0.75 : 0.55));
    this.patrons.forEach((p, i) => (p.head.rotation.y = Math.PI * 0 + Math.sin(this.t * 0.8 + i * 2) * 0.4));
    // remplissage du verre servi, couche par couche
    const t0 = (this.layers3 as any).t0;
    if (t0) {
      const el = (performance.now() - t0) / 1000;
      this.layers3.children.forEach((l: any) => (l.scale.y = Math.max(0.001, ease.outCubic(clamp01((el - l.delay) / 0.3)))));
    }
    const key = `${this.round}-${this.phase}`;
    if (happy && this.boom !== key) {
      this.boom = key;
      this.shards.burst(new THREE.Vector3(0, 2.8, -0.2), { count: 80, speed: [2, 5], gravity: 6, life: [0.8, 1.6], colors: ['#ff4d8d', '#ffe17a', '#2b8cff', '#ff8a1a'] });
    }
    this.shards.update(dt);
  }

  destroy() {
    super.destroy();
    disposeTree(this.view3d.scene);
    this.shards.dispose();
  }
}
