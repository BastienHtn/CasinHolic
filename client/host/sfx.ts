// Sons synthétisés en WebAudio : aucun fichier audio à charger.

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;
let level = 0.6; // volume des effets (bus principal)

export function unlockAudio() {
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = level;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
}
/** Volume des effets, 0..1 (0 = coupés : plus rien n'est synthétisé). */
export function setSfxVolume(v: number) {
  level = 0.6 * v;
  muted = v <= 0;
  if (master) master.gain.value = level;
}

function ready() {
  return ctx && master && ctx.state === 'running' && !muted ? ctx : null;
}

/** Réverbération (réponse impulsionnelle synthétique : bruit qui décroît), créée à la demande. */
let reverbIn: GainNode | null = null;
function reverb(c: AudioContext) {
  if (reverbIn) return reverbIn;
  const len = Math.round(c.sampleRate * 1.8);
  const ir = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  }
  const conv = c.createConvolver();
  conv.buffer = ir;
  const wet = c.createGain();
  wet.gain.value = 0.6;
  reverbIn = c.createGain();
  reverbIn.connect(conv).connect(wet).connect(master!);
  return reverbIn;
}

function tone(freq: number, dur: number, opts: { type?: OscillatorType; vol?: number; delay?: number; slideTo?: number; attack?: number; wet?: number } = {}) {
  const c = ready();
  if (!c) return;
  const t = c.currentTime + (opts.delay ?? 0);
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = opts.type ?? 'sine';
  o.frequency.setValueAtTime(freq, t);
  if (opts.slideTo) o.frequency.exponentialRampToValueAtTime(opts.slideTo, t + dur);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(opts.vol ?? 0.3, t + (opts.attack ?? 0.005));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master!);
  if (opts.wet) {
    const w = c.createGain();
    w.gain.value = opts.wet;
    g.connect(w).connect(reverb(c));
  }
  o.start(t);
  o.stop(t + dur + 0.05);
}

let noiseBuf: AudioBuffer | null = null;
function noise(dur: number, opts: { vol?: number; freq?: number; q?: number; type?: BiquadFilterType; delay?: number; slideTo?: number } = {}) {
  const c = ready();
  if (!c) return;
  if (!noiseBuf) {
    noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const t = c.currentTime + (opts.delay ?? 0);
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  const f = c.createBiquadFilter();
  f.type = opts.type ?? 'bandpass';
  f.frequency.setValueAtTime(opts.freq ?? 2000, t);
  if (opts.slideTo) f.frequency.exponentialRampToValueAtTime(opts.slideTo, t + dur);
  f.Q.value = opts.q ?? 1;
  const g = c.createGain();
  g.gain.setValueAtTime(opts.vol ?? 0.3, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(master!);
  src.start(t);
  src.stop(t + dur + 0.05);
}

let lastTick = 0;
export const sfx = {
  tick(vol = 0.25) {
    const now = performance.now();
    if (now - lastTick < 35) return;
    lastTick = now;
    noise(0.03, { freq: 3500, q: 4, vol });
    tone(1800, 0.02, { type: 'square', vol: vol * 0.15 });
  },
  chip() {
    noise(0.05, { freq: 5000, q: 2, vol: 0.35 });
    tone(2400, 0.06, { type: 'triangle', vol: 0.12, delay: 0.02 });
  },
  thunk() {
    tone(140, 0.18, { type: 'sine', vol: 0.5, slideTo: 60 });
    noise(0.08, { freq: 800, vol: 0.2 });
  },
  beep(high = false) {
    tone(high ? 1320 : 660, high ? 0.5 : 0.18, { type: 'square', vol: 0.18 });
  },
  win() {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.25, { type: 'triangle', vol: 0.25, delay: i * 0.08 }));
  },
  bigWin() {
    const notes = [523, 659, 784, 1047, 784, 1047, 1319, 1568];
    notes.forEach((f, i) => tone(f, 0.3, { type: 'square', vol: 0.13, delay: i * 0.11 }));
    notes.forEach((f, i) => tone(f / 2, 0.3, { type: 'triangle', vol: 0.2, delay: i * 0.11 }));
    for (let i = 0; i < 14; i++) tone(2000 + Math.random() * 2000, 0.08, { type: 'sine', vol: 0.08, delay: 0.9 + i * 0.06 });
  },
  lose() {
    [392, 370, 349, 294].forEach((f, i) => tone(f, i === 3 ? 0.7 : 0.28, { type: 'sawtooth', vol: 0.12, delay: i * 0.28, slideTo: i === 3 ? 220 : undefined }));
  },
  pop() {
    noise(0.35, { freq: 1200, q: 0.5, vol: 0.9, type: 'lowpass', slideTo: 300 });
    tone(180, 0.25, { vol: 0.8, slideTo: 40 });
    noise(1.6, { freq: 6000, q: 0.3, vol: 0.25, type: 'highpass', delay: 0.05 });
  },
  /** « Bass drop » du ralenti : grave qui plonge + souffle sourd + coup final. */
  bassDrop() {
    tone(150, 1.9, { type: 'sine', vol: 0.9, slideTo: 32, attack: 0.04 });
    tone(75, 1.9, { type: 'triangle', vol: 0.45, slideTo: 24, attack: 0.04 });
    noise(1.6, { freq: 900, q: 0.4, vol: 0.35, type: 'lowpass', slideTo: 80 });
    noise(1.2, { freq: 3500, q: 0.5, vol: 0.08, type: 'bandpass', slideTo: 400, delay: 0.05 });
  },
  /**
   * Roulement de tambour léger (ralenti du Black Jack) : coups de caisse claire très rapprochés,
   * en crescendo discret jusqu'à la révélation, `dur` secondes.
   */
  drumRoll(dur = 2.15) {
    const n = Math.round(dur * 24);
    for (let i = 0; i < n; i++) {
      const k = i / n;
      const accent = i % 2 ? 0.8 : 1; // main droite / main gauche
      noise(0.06, { freq: 2800 + Math.random() * 600, q: 0.9, vol: (0.04 + k * 0.09) * accent, type: 'bandpass', delay: i / 24 + Math.random() * 0.006 });
    }
    tone(110, dur, { type: 'sine', vol: 0.05, attack: dur * 0.8 }); // léger corps grave qui monte
  },
  /** Fin du roulement : coup de caisse claire + cymbale douce (la carte est révélée). */
  drumHit() {
    noise(0.14, { freq: 2200, q: 0.7, vol: 0.32, type: 'bandpass' });
    tone(150, 0.18, { vol: 0.3, slideTo: 90 });
    noise(1.3, { freq: 7000, q: 0.4, vol: 0.09, type: 'highpass', delay: 0.01 });
  },
  /** Impact à la fin du ralenti (la carte se pose face visible). */
  slam() {
    tone(90, 0.5, { vol: 0.9, slideTo: 40 });
    noise(0.25, { freq: 1400, q: 0.6, vol: 0.6, type: 'lowpass', slideTo: 200 });
  },
  whoosh() {
    noise(0.5, { freq: 400, q: 1, vol: 0.3, slideTo: 3000 });
  },
  heartbeat() {
    tone(70, 0.15, { vol: 0.7, slideTo: 45 });
    tone(65, 0.15, { vol: 0.5, slideTo: 40, delay: 0.22 });
  },
  shutter() {
    noise(0.06, { freq: 3000, vol: 0.5 });
    noise(0.1, { freq: 1500, vol: 0.4, delay: 0.08 });
  },
  /** Sabot qui frappe la piste : choc grave + claquement sec (« clop »). */
  gallop(vol = 0.12) {
    const k = vol / 0.12;
    tone(95 + Math.random() * 30, 0.09, { vol: 0.35 * k, slideTo: 50 });
    noise(0.05, { freq: 1100 + Math.random() * 500, q: 2.5, vol: 0.4 * k });
    noise(0.08, { freq: 350, q: 1, vol: 0.25 * k, type: 'lowpass' });
  },
  coin() {
    tone(1568, 0.12, { type: 'square', vol: 0.1 });
    tone(2093, 0.4, { type: 'square', vol: 0.1, delay: 0.08 });
  },
  /** Lancer de pièce : « ting » métallique aigu qui résonne pendant le vol (`flight` s), réverbéré. */
  coinToss(flight = 2) {
    // pichenette sur la pièce
    noise(0.03, { freq: 6000, q: 3, vol: 0.3 });
    // partiels inharmoniques d'un disque de métal
    [3150, 4720, 6900, 8200].forEach((f, i) => tone(f, 1.4 - i * 0.2, { vol: 0.09 / (i + 1), wet: 1.2, attack: 0.002 }));
    // la pièce qui tourne en l'air : petits reflets qui s'éloignent
    const n = Math.round(flight * 7);
    for (let i = 0; i < n; i++)
      tone(3150 + (i % 2) * 1570, 0.12, { vol: 0.03 * (1 - i / n), delay: 0.15 + (i * flight * 0.85) / n, wet: 1.5 });
  },
  /** La pièce retombe au sol : choc sourd et petit tintement étouffé. */
  coinLand() {
    tone(120, 0.25, { vol: 0.7, slideTo: 45 });
    noise(0.12, { freq: 900, q: 0.7, vol: 0.45, type: 'lowpass', slideTo: 200 });
    tone(3150, 0.18, { vol: 0.05, delay: 0.02 });
    tone(3150, 0.1, { vol: 0.03, delay: 0.16 });
  },
  fanfare() {
    const seq = [392, 523, 659, 784, 659, 784];
    seq.forEach((f, i) => tone(f, i === seq.length - 1 ? 0.8 : 0.18, { type: 'sawtooth', vol: 0.1, delay: i * 0.15 }));
  },
  /** Grésillement continu (champagne sous pression). Renvoie un contrôleur. */
  fizz() {
    const c = ready();
    if (!c) return { set: (_: number) => {}, stop: () => {} };
    if (!noiseBuf) noise(0.01, { vol: 0.0001 });
    const src = c.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 2;
    f.frequency.value = 800;
    const g = c.createGain();
    g.gain.value = 0.05;
    const o = c.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = 80;
    const og = c.createGain();
    og.gain.value = 0.03;
    src.connect(f).connect(g).connect(master!);
    o.connect(og).connect(master!);
    src.start();
    o.start();
    return {
      set(m: number) {
        f.frequency.value = 600 + m * 500;
        g.gain.value = Math.min(0.25, 0.05 + m * 0.03);
        o.frequency.value = 60 + m * 35;
        og.gain.value = Math.min(0.07, 0.02 + m * 0.008);
      },
      stop() {
        try {
          src.stop();
          o.stop();
        } catch {}
      },
    };
  },
};

/** Accès au contexte audio et au bus principal (utilisé par la page trailer pour enregistrer le son). */
export function audioTap() {
  unlockAudio();
  return { ctx: ctx!, master: master! };
}
