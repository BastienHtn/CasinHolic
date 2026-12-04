// Musique d'ambiance de l'écran TV (jamais sur les téléphones).
// Lue par un simple <audio> en streaming (requêtes partielles) : le décodage se fait hors du fil
// principal, rien n'est téléchargé d'avance et ça ne touche ni au rendu ni aux effets WebAudio.

const POS_KEY = 'casinholic-music-pos';
const FADE_MS = 4000;

let el: HTMLAudioElement | null = null;
let tracks: string[] = [];
let idx = 0;
let volume = 0; // volume voulu (0..1), déjà « perceptuel »
let started = false;
let fadeTimer = 0;
let retry = 0;

/** Volume perçu : le curseur 0–100 % suit une courbe quadratique (30 % ≈ fond discret). */
export const musicGain = (pct: number) => Math.pow(Math.max(0, Math.min(100, pct)) / 100, 2);

function savedPos(): { i: number; t: number } | null {
  try {
    const s = JSON.parse(localStorage.getItem(POS_KEY) ?? 'null');
    // on reprend où on en était si la page a été rechargée récemment (bascule HD/éco, 2D/3D…)
    if (s && Date.now() - s.at < 6 * 3600_000 && tracks[s.i]) return { i: s.i, t: s.t };
  } catch {}
  return null;
}

function fadeTo(target: number, ms = FADE_MS) {
  if (!el) return;
  clearTimeout(fadeTimer);
  const from = el.volume;
  const t0 = performance.now();
  // minuterie plutôt que requestAnimationFrame : celui-ci s'arrête quand la page n'est pas affichée
  // (onglet en arrière-plan, WebView masquée), et la musique restait alors bloquée à un volume quasi nul
  const step = () => {
    if (!el) return;
    const k = Math.min(1, (performance.now() - t0) / ms);
    el.volume = from + (target - from) * k;
    if (k < 1) fadeTimer = window.setTimeout(step, 50);
  };
  step();
}

function load(i: number, at: number) {
  if (!el) return;
  idx = i % tracks.length;
  el.loop = tracks.length === 1;
  // #t= : le navigateur demande directement le bon morceau du fichier (pas de téléchargement depuis le début)
  el.src = `${tracks[idx]}#t=${Math.max(0, Math.floor(at))}`;
  el.volume = 0;
  play();
}

function play() {
  if (!el || !volume) return;
  el.play()
    .then(() => fadeTo(volume))
    .catch(() => {
      // lecture refusée (pas encore de geste utilisateur) : on réessaiera au prochain clic / touche
      started = false;
    });
}

async function init() {
  // la liste des morceaux : on réessaie quelques fois si le serveur ne répond pas (réveil de l'hébergement, Wi-Fi…),
  // sinon la musique ne démarrait jamais de la session
  for (let i = 0; i < 6 && !tracks.length; i++) {
    try {
      const r = await fetch('/api/music');
      tracks = ((await r.json()).tracks ?? []) as string[];
    } catch {
      tracks = [];
    }
    if (!tracks.length) await new Promise((res) => setTimeout(res, 5000));
  }
  if (!tracks.length) return;
  el = new Audio();
  el.preload = 'none';
  el.addEventListener('ended', () => load(idx + 1, 0));
  // coupure réseau / fichier indisponible : on retente un peu plus tard, là où on en était
  el.addEventListener('error', () => {
    const at = el?.currentTime ?? 0;
    clearTimeout(retry);
    retry = window.setTimeout(() => started && load(idx, at), 5000);
  });
  let lastT = -1, frozen = 0;
  setInterval(() => {
    if (!el || el.paused) return void (frozen = 0);
    localStorage.setItem(POS_KEY, JSON.stringify({ i: idx, t: el.currentTime, at: Date.now() }));
    // lecture figée (réseau coupé, flux bloqué) depuis ~15 s : on relance le flux au même endroit
    frozen = el.currentTime === lastT ? frozen + 1 : 0;
    lastT = el.currentTime;
    if (frozen >= 3) {
      frozen = 0;
      load(idx, el.currentTime);
    }
  }, 5000);
}
const ready = init();
if (location.port === "5173") (window as any).__music = () => el; // inspection en dev (vite)

/** À appeler sur un geste utilisateur (ou au chargement dans l'appli TV) : démarre la musique une fois. */
export async function startMusic() {
  if (started) return;
  started = true;
  await ready;
  if (!el) return;
  if (el.src) return play();
  const pos = savedPos();
  // première écoute : départ au hasard dans le morceau, pour ne pas toujours entendre le même début
  load(pos?.i ?? Math.floor(Math.random() * tracks.length), pos?.t ?? Math.random() * 1800);
}

/** Volume de la musique (0..1). 0 = coupée (le flux est mis en pause, plus rien n'est téléchargé). */
export function setMusicVolume(v: number) {
  volume = v;
  if (!el || !started) return;
  if (!v) {
    clearTimeout(fadeTimer);
    el.volume = 0;
    el.pause();
  } else if (el.paused && el.src) play();
  else fadeTo(v, 400);
}

/** Appli TV mise en arrière-plan (touche Accueil) : on coupe, et on reprend au retour. */
export function pauseMusic(paused: boolean) {
  if (!el || !started || !el.src) return;
  if (paused) el.pause();
  else if (volume) play();
}
