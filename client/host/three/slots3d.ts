import * as THREE from 'three';
import gsap from 'gsap';
import { SYMBOLS, SYMBOL_IDS, type SymbolId } from '../../../shared/game-data.ts';
import { sfx } from '../sfx.ts';
import { SlotsScene } from '../scenes/slots.ts';
import type { Ctx } from '../scenes/base.ts';
import { canvasTexture, casinoLights, disposeTree, drawGlyph, makeView, mat, mesh, Shards } from './kit.ts';
import { Stage3D, type View3D } from './stage3d.ts';
import { isSoft } from '../../shared/soft.ts';

const ROW = 130; // hauteur d'une ligne de la 2D (offset des rouleaux en pixels)
const N = 10; // facettes par rouleau
const BETA = (Math.PI * 2) / N;
const R = 0.62;
const APO = R * Math.cos(BETA / 2);
const CHORD = 2 * R * Math.sin(BETA / 2);
const REEL_W = 0.78;
const REEL_Y = 3.45;
const REEL_Z = 0.12;
const REEL_X = [-0.92, 0, 0.92];
const PANEL_Y = 1.2; // porte du bas : le texte du résultat (HTML) s'y affiche
const TRAY = { y: 0.5, z: 1.44 }; // fond du bac à pièces
const COIN_SMALL = 0.42; // taille de la pièce pendant le lancer
const TOSS_T = 2.3; // durée du vol (la phase « double » du serveur dure 3,2 s)
const TOSS_FROM = new THREE.Vector3(0.25, 2.5, 1.9); // part du pupitre de la machine…
const TOSS_TO = new THREE.Vector3(0, 0.03, 4.6); // …et retombe au sol, à l'avant de la scène
// cadrages caméra : normal, et pendant le lancer (on suit la pièce jusqu'au sol)
const CAM_N = { pos: new THREE.Vector3(1.4, 4.2, 13.3), look: new THREE.Vector3(0.15, 3.55, 0) };
const CAM_T = { pos: new THREE.Vector3(1.0, 3.4, 13.0), look: new THREE.Vector3(0.1, 1.9, 1.5) };
/** Gros plan sur les rouleaux en fin de tirage. */
const CAM_R = { pos: new THREE.Vector3(0.2, 3.7, 8.4), look: new THREE.Vector3(0.05, 3.3, 0) };
// texture d'une facette au bon ratio (sinon les emojis sont étirés)
const FACE_TW = 512;
const FACE_TH = Math.round((FACE_TW * CHORD) / REEL_W);

const GOLD = 0xc8962e;
const GOLD_LIGHT = 0xe8c060;
const BRASS = 0x8a5f1c;

/** Boîte chanfreinée low-poly (une seule rangée de biseaux). */
function cbox(w: number, h: number, d: number, c = 0.06) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2 + c, -h / 2 + c);
  s.lineTo(w / 2 - c, -h / 2 + c);
  s.lineTo(w / 2 - c, h / 2 - c);
  s.lineTo(-w / 2 + c, h / 2 - c);
  s.lineTo(-w / 2 + c, -h / 2 + c);
  const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * c, bevelEnabled: true, bevelThickness: c, bevelSize: c, bevelSegments: 1 });
  g.translate(0, 0, -(d - 2 * c) / 2);
  return g;
}

/**
 * Machine à sous de casino en low-poly dorée, avec les éléments d'une vraie machine :
 * gyrophare (« candle »), enseigne lumineuse, vitre de la table des gains, fenêtre à 3 rouleaux,
 * compteurs CRÉDIT / MISE / GAIN, pupitre à boutons et monnayeur, porte basse (écran des résultats),
 * bac à pièces, socle et levier latéral. Les rouleaux suivent exactement les bandes de la scène 2D.
 */
export class Slots3DScene extends SlotsScene {
  view3d: View3D;
  machine = new THREE.Group();
  reels3d: { g: THREE.Group; faces: THREE.Mesh[] }[] = [];
  symMat = new Map<SymbolId, THREE.Material>();
  bulbs3d: THREE.Mesh[] = [];
  bulbOn: THREE.Material;
  bulbOff: THREE.Material;
  candle: THREE.MeshStandardMaterial | null = null;
  arm = new THREE.Group();
  payline3d: THREE.Mesh;
  screenMat: THREE.MeshStandardMaterial | null = null;
  shards = new Shards();
  shakeT = 0;
  // pièce du quitte ou double
  coin3d = new THREE.Group();
  coinBody = new THREE.Group();
  dim: THREE.Mesh;
  coinMode: 'off' | 'toss' | 'rest' | 'reveal' = 'off';
  coinT = 0;
  coinFace = 1;
  revealFrom = new THREE.Vector3();
  tossFromX = 0;
  tossToX = 0;
  camK = 0;
  camR = 0;
  revealRot = new THREE.Euler();

  constructor(ctx: Ctx, hud: HTMLDivElement) {
    super(ctx, hud);
    // ne garder de la 2D que les particules et le flash (la pièce est en 3D)
    const keep = new Set<any>([this.fx, this.flash]);
    this.root.children.forEach((c) => (c.visible = keep.has(c)));

    this.view3d = makeView({ x: 370, y: 0, w: 860, h: 900 }, 33);
    const { scene, camera } = this.view3d;
    camera.position.copy(CAM_N.pos);
    camera.lookAt(CAM_N.look);
    camera.updateMatrixWorld();
    casinoLights(scene, { size: 5, key: new THREE.Vector3(-3, 9, 8), target: new THREE.Vector3(0, 3, 0) });
    const fill = new THREE.PointLight(0xfff0c8, 6, 7);
    fill.position.set(0, REEL_Y, 2.4);
    scene.add(fill);

    this.bulbOn = new THREE.MeshStandardMaterial({ color: 0xfff3c0, emissive: 0xffc43a, emissiveIntensity: 2.4, flatShading: true });
    this.bulbOff = new THREE.MeshStandardMaterial({ color: 0x8a6a2a, emissive: 0x2a1800, emissiveIntensity: 0.4, flatShading: true });
    for (const id of SYMBOL_IDS) {
      const tex = canvasTexture(FACE_TW, FACE_TH, (g) => {
        const grd = g.createLinearGradient(0, 0, 0, FACE_TH);
        grd.addColorStop(0, '#e2dccd');
        grd.addColorStop(0.5, '#ffffff');
        grd.addColorStop(1, '#e2dccd');
        g.fillStyle = grd;
        g.fillRect(0, 0, FACE_TW, FACE_TH);
        // symbole carré, centré, à la hauteur de la facette : pas de déformation
        const sz = FACE_TH * 1.02;
        g.save();
        g.translate((FACE_TW - sz) / 2, (FACE_TH - sz) / 2);
        drawGlyph(g, SYMBOLS[id].glyph, sz, { seven: id === 'seven' });
        g.restore();
      });
      this.symMat.set(id, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }));
    }

    this.buildCabinet();
    this.buildReels();
    this.buildLever();
    this.payline3d = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.025, 0.02), new THREE.MeshBasicMaterial({ color: 0xff3d7f, transparent: true, opacity: 0.45 }));
    this.payline3d.position.set(0, REEL_Y, REEL_Z + R + 0.06);
    this.machine.add(this.payline3d);

    // pièce 3D + voile sombre circulaire derrière elle
    const vignette = canvasTexture(256, 256, (g) => {
      const grd = g.createRadialGradient(128, 128, 20, 128, 128, 128);
      grd.addColorStop(0, 'rgba(0,0,0,1)');
      grd.addColorStop(0.6, 'rgba(0,0,0,.85)');
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd;
      g.fillRect(0, 0, 256, 256);
    });
    this.dim = new THREE.Mesh(new THREE.PlaneGeometry(5.5, 5.5), new THREE.MeshBasicMaterial({ map: vignette, transparent: true, opacity: 0, depthWrite: false }));
    this.dim.position.set(0, REEL_Y, 1.9);
    this.dim.visible = false;
    this.buildCoin();
    this.coin3d.add(this.coinBody);
    this.coin3d.position.set(0.3, 1.4, 3.2);
    this.coin3d.visible = false;
    scene.add(this.machine, this.dim, this.coin3d, this.shards.group);
  }

  protected drawMachine() {}
  protected drawLever() {}

  private buildCabinet() {
    const gold = mat(GOLD, { metalness: 0.6, roughness: 0.38 });
    const trim = mat(GOLD_LIGHT, { metalness: 0.65, roughness: 0.3 });
    const brass = mat(BRASS, { metalness: 0.5, roughness: 0.45 });
    const black = mat(0x0c0306, { roughness: 0.8 });
    const chrome = mat(0xcfcfcf, { metalness: 0.7, roughness: 0.3 });
    const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
      const o = mesh(geo, m);
      o.position.set(x, y, z);
      this.machine.add(o);
      return o;
    };
    const plane = (w: number, h: number, tex: THREE.Texture, x: number, y: number, z: number, glow = 0.45) =>
      add(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: glow }), x, y, z);

    // ---- sol : tapis rond qui s'estompe (la pièce du quitte ou double y atterrit, à l'avant)
    const carpet = canvasTexture(512, 512, (c) => {
      c.fillStyle = '#4a0a1c';
      c.fillRect(0, 0, 512, 512);
      c.strokeStyle = 'rgba(232,192,96,.35)';
      c.lineWidth = 3;
      for (let x = -512; x < 1024; x += 64) {
        c.beginPath();
        c.moveTo(x, 0);
        c.lineTo(x + 512, 512);
        c.moveTo(x + 512, 0);
        c.lineTo(x, 512);
        c.stroke();
      }
      // fondu vers le transparent
      c.globalCompositeOperation = 'destination-in';
      const grd = c.createRadialGradient(256, 256, 90, 256, 256, 250);
      grd.addColorStop(0, 'rgba(0,0,0,1)');
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = grd;
      c.fillRect(0, 0, 512, 512);
    });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(2.7, 24), new THREE.MeshStandardMaterial({ map: carpet, transparent: true, depthWrite: false, roughness: 1 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0.005, 3.4);
    floor.receiveShadow = true;
    this.machine.add(floor);
    // ---- socle + porte basse (écran des résultats) + bac à pièces
    add(cbox(4.0, 0.45, 2.6, 0.08), brass, 0, 0.225, 0.05);
    add(cbox(3.6, 1.45, 2.3, 0.08), gold, 0, 1.17, 0);
    const screenTex = canvasTexture(1024, 360, (c) => {
      const grd = c.createLinearGradient(0, 0, 0, 360);
      grd.addColorStop(0, '#3a0716');
      grd.addColorStop(1, '#12030a');
      c.fillStyle = grd;
      c.fillRect(0, 0, 1024, 360);
      for (let i = 0; i < 90; i++) {
        c.fillStyle = `rgba(255,220,150,${0.1 + Math.random() * 0.35})`;
        c.fillRect(Math.random() * 1024, Math.random() * 360, 2, 2);
      }
      c.strokeStyle = 'rgba(232,192,96,.6)';
      c.lineWidth = 6;
      c.strokeRect(14, 14, 996, 332);
    });
    this.screenMat = plane(3.0, 0.92, screenTex, 0, PANEL_Y, 1.16, 0.35).material as THREE.MeshStandardMaterial;
    for (const [w, h, x, y] of [[3.16, 0.08, 0, PANEL_Y + 0.5], [3.16, 0.08, 0, PANEL_Y - 0.5], [0.08, 1.08, 1.54, PANEL_Y], [0.08, 1.08, -1.54, PANEL_Y]] as const) {
      add(new THREE.BoxGeometry(w, h, 0.08), trim, x, y, 1.17);
    }
    // bac à pièces creux (la pièce du quitte ou double y retombe, cachée par la façade)
    add(new THREE.BoxGeometry(2.0, 0.04, 0.62), black, 0, TRAY.y - 0.03, TRAY.z);
    add(cbox(2.2, 0.3, 0.1, 0.03), gold, 0, 0.6, 1.76);
    for (const sx of [-1, 1]) add(cbox(0.1, 0.3, 0.64, 0.03), gold, sx * 1.05, 0.6, 1.44);
    add(new THREE.BoxGeometry(2.2, 0.06, 0.12), chrome, 0, 0.76, 1.76);
    // ---- pupitre incliné : boutons de jeu + monnayeur
    const deck = add(cbox(3.9, 0.3, 1.1, 0.05), trim, 0, 1.98, 1.2);
    deck.rotation.x = 0.3;
    const deckTop = (x: number, w: number, color: number, glow: number) => {
      const b = add(cbox(w, 0.12, 0.32, 0.03), mat(color, { emissive: color, emissiveIntensity: glow, roughness: 0.3 }), x, 2.18, 1.15);
      b.rotation.x = 0.3;
      return b;
    };
    deckTop(-1.35, 0.5, 0xf4f0e6, 0.15);
    deckTop(-0.75, 0.5, 0xf4f0e6, 0.15);
    deckTop(-0.15, 0.5, 0xffd23a, 0.35);
    deckTop(0.65, 0.8, 0xe0202a, 0.5); // gros bouton SPIN
    const slot = add(cbox(0.42, 0.2, 0.36, 0.03), chrome, 1.45, 2.2, 1.05);
    slot.rotation.x = 0.3;
    const slit = add(new THREE.BoxGeometry(0.05, 0.03, 0.22), black, 1.45, 2.31, 1.05);
    slit.rotation.x = 0.3;
    // ---- partie haute : fond, montants, traverse basse (compteurs), traverse haute
    add(cbox(3.6, 3.3, 1.0, 0.06), gold, 0, 3.75, -0.65);
    add(new THREE.BoxGeometry(3.0, 1.4, 0.06), black, 0, REEL_Y, -0.48);
    add(cbox(3.6, 0.76, 2.0, 0.06), gold, 0, 2.42, -0.15);
    add(cbox(3.6, 0.26, 2.0, 0.06), gold, 0, 4.25, -0.15);
    for (const s of [-1, 1]) add(cbox(0.32, 1.4, 2.0, 0.05), gold, s * 1.64, REEL_Y, -0.15);
    // compteurs LED rouges CRÉDIT / MISE / GAIN
    const meters = canvasTexture(1024, 110, (c) => {
      c.fillStyle = '#060204';
      c.fillRect(0, 0, 1024, 110);
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      ['CRÉDIT', 'MISE', 'GAIN'].forEach((l, i) => {
        const x = 170 + i * 340;
        c.fillStyle = '#e8c060';
        c.font = 'bold 26px "Josefin Sans", sans-serif';
        c.fillText(l, x, 24);
        c.fillStyle = '#1a0306';
        c.fillRect(x - 120, 44, 240, 56);
        c.font = 'bold 50px monospace';
        c.shadowColor = '#ff2a2a';
        c.shadowBlur = 14;
        c.fillStyle = '#ff4a3a';
        c.fillText(['0088', '01', '0000'][i], x, 74);
        c.shadowBlur = 0;
      });
    });
    plane(3.0, 0.3, meters, 0, 2.5, 0.86, 0.6);
    // ---- fenêtre des rouleaux : cadre doré clair + séparateurs
    for (const [w, h, x, y] of [[3.06, 0.1, 0, REEL_Y + 0.72], [3.06, 0.1, 0, REEL_Y - 0.72], [0.1, 1.54, 1.48, REEL_Y], [0.1, 1.54, -1.48, REEL_Y]] as const) {
      add(new THREE.BoxGeometry(w, h, 0.12), trim, x, y, 0.9);
    }
    for (const x of [-0.46, 0.46]) add(new THREE.BoxGeometry(0.08, 1.36, 0.5), trim, x, REEL_Y, 0.62);
    // ---- vitre de la table des gains
    add(cbox(3.6, 1.1, 2.0, 0.06), gold, 0, 4.93, -0.15);
    const pay = canvasTexture(1024, 300, (c) => {
      c.fillStyle = '#2a0614';
      c.fillRect(0, 0, 1024, 300);
      c.strokeStyle = '#e8c060';
      c.lineWidth = 6;
      c.strokeRect(10, 10, 1004, 280);
      c.textBaseline = 'middle';
      c.fillStyle = '#e8c060';
      c.font = '34px Righteous, sans-serif';
      c.textAlign = 'center';
      c.fillText('TABLE DES GAINS', 512, 40);
      const rows: [string, string, string][] = [
        // du plus fréquent au plus rare : chaque palier rapporte plus que le précédent
        ['paire', '+1', '#3fd68c'], ['🍒🍒🍒', '+2', '#3fd68c'], ['🍋🍋🍋', '+3', '#3fd68c'], ['🔔🔔🔔', '+4', '#3fd68c'], ['💎💎💎', '+6', '#3fd68c'],
        ['7 7 7', 'JACKPOT', '#ffd23a'],
        ...((isSoft() ? [['🍺', '−1 / 🍺', '#ff7a85']] : [['🍺🍺', 'bois 1', '#ff7a85'], ['🍺🍺🍺', 'bois 2', '#ff7a85']]) as [string, string, string][]),
        ['💀💀💀', isSoft() ? '−½' : 'CUL SEC', '#ff7a85'],
      ];
      rows.forEach(([sym, val, col], i) => {
        const x = i < 5 ? 70 : 560;
        const y = 82 + (i % 5) * 42;
        c.textAlign = 'left';
        c.font = sym.startsWith('7') || sym === 'paire' ? 'bold 31px Righteous, sans-serif' : '31px "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
        c.fillStyle = sym.startsWith('7') ? '#ff2a3a' : '#f3e9c6';
        c.fillText(sym, x, y);
        c.font = '30px Righteous, sans-serif';
        c.fillStyle = col;
        c.textAlign = 'right';
        c.fillText(val, x + 390, y);
      });
    });
    plane(3.1, 0.9, pay, 0, 4.93, 0.86, 0.5);
    // ---- enseigne (« topper ») lumineuse, chapeau arrondi, gyrophare
    add(cbox(3.9, 0.9, 2.2, 0.08), trim, 0, 5.94, -0.1);
    const sign = canvasTexture(1024, 200, (c) => {
      const grd = c.createLinearGradient(0, 0, 0, 200);
      grd.addColorStop(0, '#8c1a3c');
      grd.addColorStop(1, '#3a0716');
      c.fillStyle = grd;
      c.fillRect(0, 0, 1024, 200);
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = '120px Limelight, Righteous, serif';
      c.shadowColor = '#ffb020';
      for (const b of [30, 12]) {
        c.shadowBlur = b;
        c.fillStyle = '#ffd36a';
        c.fillText('CASINHOLIC', 512, 112);
      }
      c.shadowBlur = 0;
      c.fillStyle = '#fff3d0';
      c.fillText('CASINHOLIC', 512, 112);
    });
    plane(3.3, 0.62, sign, 0, 5.94, 1.01, 0.8);
    const cap = add(new THREE.CylinderGeometry(0.55, 0.55, 3.9, 8, 1, false, 0, Math.PI), gold, 0, 6.39, -0.1);
    cap.rotation.z = Math.PI / 2;
    cap.scale.set(0.55, 1, 1.9);
    add(new THREE.CylinderGeometry(0.22, 0.28, 0.2, 8), brass, 0, 6.75, -0.1);
    this.candle = new THREE.MeshStandardMaterial({ color: 0xe0202a, emissive: 0xff1a1a, emissiveIntensity: 0.4, flatShading: true });
    add(new THREE.CylinderGeometry(0.2, 0.2, 0.32, 8), this.candle, 0, 7.0, -0.1);
    add(new THREE.CylinderGeometry(0.2, 0.2, 0.22, 8), mat(0xfff6e0, { emissive: 0xfff0c0, emissiveIntensity: 0.6 }), 0, 7.27, -0.1);
    add(new THREE.CylinderGeometry(0.12, 0.22, 0.1, 8), brass, 0, 7.43, -0.1);
    // ampoules : cadre de l'enseigne + bandeaux lumineux verticaux de chaque côté
    const bulbGeo = new THREE.IcosahedronGeometry(0.06, 0);
    const bulb = (x: number, y: number, z: number) => {
      const b = new THREE.Mesh(bulbGeo, this.bulbOff);
      b.position.set(x, y, z);
      this.bulbs3d.push(b);
      this.machine.add(b);
    };
    for (let i = 0; i < 14; i++) bulb(-1.75 + i * 0.27, 6.33, 1.02);
    for (let i = 13; i >= 0; i--) bulb(-1.75 + i * 0.27, 5.55, 1.02);
    for (const s of [-1, 1]) for (let i = 0; i < 12; i++) bulb(s * 1.83, 0.75 + i * 0.4, s > 0 ? 1.02 : 1.02);
  }

  private buildReels() {
    const faceGeo = new THREE.PlaneGeometry(REEL_W, CHORD * 1.002);
    const capGeo = new THREE.CylinderGeometry(R * 1.02, R * 1.02, 0.04, N);
    capGeo.rotateZ(Math.PI / 2);
    const capMat = mat(BRASS, { metalness: 0.5, roughness: 0.45 });
    REEL_X.forEach((x) => {
      const g = new THREE.Group();
      const faces: THREE.Mesh[] = [];
      for (let j = 0; j < N; j++) {
        const a = j * BETA;
        const f = new THREE.Mesh(faceGeo, this.symMat.get(SYMBOL_IDS[j % SYMBOL_IDS.length])!);
        f.position.set(0, APO * Math.sin(a), APO * Math.cos(a));
        f.rotation.x = -a;
        faces.push(f);
        g.add(f);
      }
      for (const s of [-1, 1]) {
        const cap = new THREE.Mesh(capGeo, capMat);
        cap.position.x = (s * REEL_W) / 2;
        g.add(cap);
      }
      g.position.set(x, REEL_Y, REEL_Z);
      this.reels3d.push({ g, faces });
      this.machine.add(g);
    });
  }

  private buildLever() {
    const gold = mat(GOLD, { metalness: 0.6, roughness: 0.38 });
    // boîtier rond du levier sur le flanc droit
    const hub = mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.4, 10), gold);
    hub.rotation.z = Math.PI / 2;
    hub.position.set(1.98, 3.2, 0.15);
    this.machine.add(hub);
    const hubCap = mesh(new THREE.CylinderGeometry(0.26, 0.3, 0.12, 10), mat(GOLD_LIGHT, { metalness: 0.65, roughness: 0.3 }));
    hubCap.rotation.z = Math.PI / 2;
    hubCap.position.set(2.22, 3.2, 0.15);
    this.machine.add(hubCap);
    const stick = mesh(new THREE.CylinderGeometry(0.065, 0.09, 2.1, 7), mat(0xcfcfcf, { metalness: 0.7, roughness: 0.3 }));
    stick.position.y = 1.05;
    const knob = mesh(new THREE.IcosahedronGeometry(0.3, 1), mat(0xe0202a, { roughness: 0.3, emissive: 0x3a0008 }));
    knob.position.y = 2.2;
    this.arm.add(stick, knob);
    this.arm.position.set(2.3, 3.2, 0.15);
    this.arm.rotation.z = -0.12;
    this.machine.add(this.arm);
  }

  /** Pièce : tranche dorée + deux faces planes (×2 / 💀), toujours lisibles à l'endroit. */
  private buildCoin() {
    const face = (label: string, dark: boolean) =>
      canvasTexture(256, 256, (g) => {
        const grd = g.createRadialGradient(100, 90, 10, 128, 128, 140);
        grd.addColorStop(0, dark ? '#eeeeee' : '#fff3b0');
        grd.addColorStop(0.5, dark ? '#9a9a9a' : '#e8c56a');
        grd.addColorStop(1, dark ? '#4a4a4a' : '#a87b23');
        g.fillStyle = grd;
        g.fillRect(0, 0, 256, 256);
        g.strokeStyle = dark ? '#333' : '#8a6414';
        g.lineWidth = 12;
        g.beginPath();
        g.arc(128, 128, 112, 0, Math.PI * 2);
        g.stroke();
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        if (label === 'skull') drawGlyph(g, '💀', 256);
        else {
          g.font = '120px Righteous, sans-serif';
          g.fillStyle = '#5a3a00';
          g.fillText(label, 128, 138);
        }
      });
    const fmat = (t: THREE.Texture) => new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.55, metalness: 0.4, roughness: 0.35 });
    const r = 0.95;
    const th = 0.18;
    const front = new THREE.Mesh(new THREE.CircleGeometry(r, 18), fmat(face('×2', false)));
    front.position.z = th / 2;
    const back = new THREE.Mesh(new THREE.CircleGeometry(r, 18), fmat(face('skull', true)));
    back.position.z = -th / 2;
    back.rotation.y = Math.PI; // vue de dos, le 💀 est à l'endroit
    const edgeGeo = new THREE.CylinderGeometry(r, r, th, 18, 1, true);
    edgeGeo.rotateX(Math.PI / 2);
    const edge = new THREE.Mesh(edgeGeo, mat(0xc9a13b, { metalness: 0.85, roughness: 0.3, side: THREE.DoubleSide }));
    this.coinBody.add(front, back, edge);
  }

  // ------------------------------------------------------------ pièce « quitte ou double » : chute verticale en tournoyant
  // ------------------------------------------------------------ pièce « quitte ou double » : un vrai pile ou face
  // 1) la pièce est lancée d'une pichenette, monte en tournoyant puis retombe à plat dans le bac (résultat caché)
  // 2) quand le serveur donne le résultat, on la ramasse et on la tend vers l'écran, face lisible à l'endroit
  protected flipCoin(face: number) {
    // le serveur connaît déjà le résultat : la pièce retombe à plat sur la bonne face (×2 ou 💀 vers le haut)
    this.doubleKey = `d${this.resultKey.slice(1)}`;
    this.coinFace = face;
    this.coin3d.visible = true;
    this.dim.visible = false;
    this.coinMode = 'toss';
    this.coinT = 0;
    this.coin3d.position.copy(TOSS_FROM);
    this.coin3d.scale.setScalar(COIN_SMALL);
    this.tossFromX = -Math.PI / 2;
    this.tossToX = (face ? -Math.PI / 2 : Math.PI / 2) - Math.PI * 2 * 6; // 6 tours en l'air
    this.coinBody.rotation.set(this.tossFromX, 0, 0);
    this.coinBody.traverse((o) => (o.castShadow = true));
    sfx.coinToss(TOSS_T);
  }

  protected showCoinFace(face: number) {
    // ramassage : on part de la position actuelle (au sol) vers le centre de l'écran
    this.coinFace = face;
    this.coinMode = 'reveal';
    this.coinT = 0;
    this.revealFrom.copy(this.coin3d.position);
    // la pièce est à plat face visible vers le haut : on l'exprime comme « basculée de -90° »
    // (pour le 💀, retournée d'un demi-tour) afin que le geste de présentation soit un simple redressement
    const wrap = (v: number) => ((((v + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI;
    const r = this.coinBody.rotation;
    if (face) this.revealRot.set(-Math.PI / 2, 0, wrap(r.z));
    else this.revealRot.set(-Math.PI / 2, Math.PI, wrap(r.z + Math.PI));
    this.coinBody.rotation.copy(this.revealRot);
    this.dim.visible = true;
  }

  private coinRevealed() {
    if (this.coinFace) {
      sfx.bigWin();
      this.shards.burst(new THREE.Vector3(0.1, REEL_Y, 4.4), { count: 120, speed: [3, 8], up: 1, gravity: 6, life: [1, 2] });
    } else {
      sfx.lose();
      gsap.fromTo(this.flash, { alpha: 0.5 }, { alpha: 0, duration: 1 });
    }
  }

  /** Assigne à chaque facette le symbole de la bande 2D qui doit passer devant. */
  private syncReel(k: number) {
    const reel = this.reels[k];
    const r3 = this.reels3d[k];
    const idx = reel.offset / ROW;
    r3.g.rotation.x = idx * BETA;
    const c = 1 + idx;
    for (let j = 0; j < N; j++) {
      const s = j + 1 + N * Math.round((c - (j + 1)) / N);
      const id = reel.strip[s] ?? reel.strip[((s % reel.strip.length) + reel.strip.length) % reel.strip.length];
      const m = this.symMat.get(id);
      if (m && r3.faces[j].material !== m) r3.faces[j].material = m;
    }
  }

  protected celebrate(r: any) {
    super.celebrate(r);
    if (!r) return;
    const win = new THREE.Vector3(0, REEL_Y, 1.4);
    if (r.kind === 'jackpot') {
      this.shakeT = 0.9;
      this.shards.burst(win, { count: 160, speed: [3, 8], up: 1.4, gravity: 7, life: [1.4, 2.6] });
      this.shards.burst(win, { count: 60, colors: ['#ffe17a', '#ffffff'], speed: [2, 6], up: 1, gravity: 2, life: [0.6, 1.2], glow: true, size: 0.7 });
    } else if (r.kind === 'triple') {
      this.shakeT = 0.4;
      this.shards.burst(win, { count: 80, speed: [2, 6], up: 1.4, gravity: 7, life: [1, 2] });
    } else if (r.kind === 'pair') {
      this.shards.burst(win, { count: 20, colors: ['#ffe17a', '#fff'], speed: [1, 3], glow: true, size: 0.6, life: [0.5, 1] });
    }
  }

  resEl: HTMLElement | null = null;
  /** Cale le texte du résultat (HTML de la 2D) sur l'écran de la porte basse, même quand la caméra bouge. */
  private placeResult() {
    if (!this.resEl?.isConnected) return;
    const p = Stage3D.project(this.view3d, new THREE.Vector3(0, PANEL_Y, 1.17));
    this.resEl.style.top = `${Math.round(p.y)}px`;
    this.resEl.style.transform = "translateY(-50%)";
    this.resEl.style.left = `${Math.round(p.x - 300)}px`;
  }

  update(s: any) {
    super.update(s);
    const ph = s.game.phase;
    if (ph !== 'double' && ph !== 'doubleResult') {
      this.coin3d.visible = false;
      this.dim.visible = false;
      this.coinMode = 'off';
    }
    // le texte du résultat (HTML de la 2D) s'affiche sur l'écran du caisson bas
    const res = this.hud.lastElementChild as HTMLElement | null;
    if (res && res.style.top === '690px') {
      this.resEl = res;
      this.placeResult();
    }
  }

  tick(dt: number) {
    super.tick(dt);
    for (let k = 0; k < 3; k++) this.syncReel(k);
    const ph = Math.floor(this.t * this.bulbSpeed);
    this.bulbs3d.forEach((b, i) => (b.material = (i + ph) % 3 === 0 ? this.bulbOn : this.bulbOff));
    // gyrophare : clignote pendant les tirages et sur les gains
    if (this.candle) this.candle.emissiveIntensity = this.bulbSpeed > 2 ? (Math.floor(this.t * 6) % 2 ? 2.2 : 0.3) : 0.4;
    if (this.screenMat) this.screenMat.emissiveIntensity = 0.35 + (this.bulbSpeed > 2 ? Math.abs(Math.sin(this.t * 8)) * 0.3 : 0);
    // levier : la 2D l'écrase (scale.y 1 → -0.75), on le bascule vers l'avant
    const pull = Math.max(0, Math.min(1, (1 - this.lever.scale.y) / 1.75));
    this.arm.rotation.x = pull * 1.6;
    (this.payline3d.material as THREE.MeshBasicMaterial).opacity = this.teasing ? 0.5 + Math.sin(this.t * 20) * 0.5 : this.payline.alpha * 0.75;
    // pièce : lancer → atterrissage à plat dans le bac → ramassage et présentation du résultat
    if (this.coinMode !== 'off') {
      this.coinT += dt;
      const dm = this.dim.material as THREE.MeshBasicMaterial;
      dm.opacity = this.coinMode === 'reveal' ? Math.min(0.75, dm.opacity + dt * 2) : 0;
      const p = this.coin3d.position;
      const rb = this.coinBody.rotation;
      if (this.coinMode === 'toss') {
        const u = Math.min(1, this.coinT / TOSS_T);
        // lancer en cloche vers l'avant : sommet au-dessus du pupitre, chute au sol devant tout le monde
        p.lerpVectors(TOSS_FROM, TOSS_TO, u);
        p.y += 4 * 3.0 * u * (1 - u);
        // culbutes tranche par-dessus tranche, qui ralentissent pour finir pile à plat sur la bonne face
        rb.x = this.tossFromX + (this.tossToX - this.tossFromX) * (1 - (1 - u) * (1 - u));
        rb.y = Math.sin(this.coinT * 4) * 0.12 * (1 - u);
        rb.z = 0;
        if (u >= 1) {
          this.coinMode = 'rest';
          this.coinT = 0;
          rb.x = this.tossToX;
          sfx.coinLand();
        }
      } else if (this.coinMode === 'rest') {
        // petit rebond, puis la pièce vibre sur sa tranche avant de s'immobiliser à plat
        const k = Math.max(0, 1 - this.coinT / 0.8);
        p.y = TOSS_TO.y + Math.abs(Math.sin(this.coinT * 12)) * 0.25 * k * k;
        rb.y = Math.sin(this.coinT * 26) * 0.22 * k; // inclinaison qui s'amortit
        rb.z += dt * 10 * k; // et tourne un peu sur elle-même
      } else {
        const u = Math.min(1, this.coinT / 1.0);
        const e = 1 - Math.pow(1 - u, 3);
        const target = new THREE.Vector3(0.1, REEL_Y, 4.4);
        p.lerpVectors(this.revealFrom, target, e);
        p.y += Math.sin(u * Math.PI) * 0.8; // on la ramasse au sol
        this.coin3d.scale.setScalar(COIN_SMALL + (1 - COIN_SMALL) * e);
        // de « à plat » à « face à l'écran » (×2 : rotation y = 0 ; 💀 : y = π, lisible à l'endroit)
        rb.x = this.revealRot.x + (0 - this.revealRot.x) * e;
        rb.y = this.revealRot.y + ((this.coinFace ? 0 : Math.PI) - this.revealRot.y) * e;
        rb.z = this.revealRot.z * (1 - e);
        if (u >= 1 && this.coinT - dt < 1.0) this.coinRevealed();
        if (u >= 1) this.coin3d.scale.setScalar(1 + Math.max(0, 0.18 - (this.coinT - 1.0) * 0.6));
      }
    } else (this.dim.material as THREE.MeshBasicMaterial).opacity = 0;
    const wantK = this.coinMode === 'toss' || this.coinMode === 'rest' ? 1 : 0;
    // gros plan sur les rouleaux : dernière seconde du tirage, puis ~2,5 s sur le résultat
    const now = performance.now();
    const wantR =
      !wantK && ((this.slotPhase === 'spin' && now > this.spinEnd - 1100) || (this.slotPhase === 'result' && now - this.resultAt < 2600)) ? 1 : 0;
    if (Math.abs(wantK - this.camK) > 0.001 || Math.abs(wantR - this.camR) > 0.001) {
      this.camK += (wantK - this.camK) * Math.min(1, dt * 3);
      this.camR += (wantR - this.camR) * Math.min(1, dt * (wantR ? 3.2 : 2.4));
      const e = this.camK * this.camK * (3 - 2 * this.camK);
      const r = this.camR * this.camR * (3 - 2 * this.camR);
      const cam = this.view3d.camera;
      cam.position.lerpVectors(CAM_N.pos, CAM_T.pos, e).lerp(CAM_R.pos, r);
      cam.lookAt(new THREE.Vector3().lerpVectors(CAM_N.look, CAM_T.look, e).lerp(CAM_R.look, r));
      cam.updateMatrixWorld();
      this.placeResult();
    }
    // petit tremblement de la machine sur les gros gains
    if (this.shakeT > 0) {
      this.shakeT -= dt;
      const a = Math.max(0, this.shakeT) * 0.06;
      this.machine.position.set(Math.sin(this.t * 70) * a, Math.abs(Math.sin(this.t * 55)) * a * 0.5, 0);
      this.machine.rotation.z = Math.sin(this.t * 60) * a * 0.15;
    } else {
      this.machine.position.set(0, 0, 0);
      this.machine.rotation.z = 0;
    }
    this.shards.update(dt);
  }

  destroy() {
    super.destroy();
    disposeTree(this.view3d.scene);
    this.symMat.forEach((m) => m.dispose());
    this.bulbOn.dispose();
    this.bulbOff.dispose();
    this.shards.dispose();
  }
}
