// Avatars Casinholic : 5 messieurs en smoking, 5 dames en tenue de soirée.
// Les visages sont « statuette dorée » : aucune couleur de peau, tout le monde peut s'y reconnaître.
// Un avatar peut aussi être une photo : 'photo:<url>' (servie par le serveur).

export const AVATAR_IDS = ['m1', 'm2', 'm3', 'm4', 'm5', 'f1', 'f2', 'f3', 'f4', 'f5'] as const;
export type AvatarId = (typeof AVATAR_IDS)[number];
export const AVATAR_NAMES: Record<AvatarId, string> = {
  m1: 'Le Classique', m2: 'Le Barbu', m3: 'Le Magicien', m4: 'Le Flambeur', m5: 'Le Crooner',
  f1: 'La Diva', f2: 'La Garçonne', f3: 'La Duchesse', f4: 'La Star', f5: 'La Mystérieuse',
};
export const isAvatarId = (a: string): a is AvatarId => (AVATAR_IDS as readonly string[]).includes(a);

// Catégorie « Dream Team » : images JPEG déposées dans le dossier avatars/dream-team/ du projet,
// servies par le serveur sous /avatars/dream-team/<fichier>. Identifiant d'avatar : 'dt:<fichier>'.
export const DREAM_TEAM_PREFIX = 'dt:';
export const DREAM_TEAM_URL = '/avatars/dream-team/';
export const isDreamTeamFile = (f: string) => /^[\p{L}\p{N}_ .()'-]{1,80}\.jpe?g$/iu.test(f);
/** Nom affiché à partir du nom de fichier : « jean-michel_2.jpg » → « Jean michel 2 ». */
export function dreamTeamName(file: string) {
  const n = file.replace(/\.jpe?g$/i, '').replace(/^avatar[-_ ]+/i, '').replace(/[-_]+/g, ' ').trim();
  return n.charAt(0).toUpperCase() + n.slice(1);
}


const FACE = '#dcb55e';
const SHADE = '#b48d3c';
const INK = '#3b2410';

const head = `<rect x="44" y="56" width="12" height="14" fill="${SHADE}"/>
  <ellipse cx="35.5" cy="46" rx="3" ry="4.5" fill="${SHADE}"/><ellipse cx="64.5" cy="46" rx="3" ry="4.5" fill="${SHADE}"/>
  <ellipse cx="50" cy="44" rx="15" ry="17.5" fill="${FACE}"/>
  <ellipse cx="45" cy="36" rx="5" ry="3" fill="#fff" opacity=".18"/>`;
const eyes = `<circle cx="44" cy="45" r="1.9" fill="${INK}"/><circle cx="56" cy="45" r="1.9" fill="${INK}"/>`;
const lashes = `<path d="M41.5 43.2l-1.6-1.4M43 42.3l-.8-1.8M58.5 43.2l1.6-1.4M57 42.3l.8-1.8" stroke="${INK}" stroke-width="1" stroke-linecap="round"/>`;
const smile = `<path d="M45 53.5q5 4 10 0" fill="none" stroke="${INK}" stroke-width="1.6" stroke-linecap="round"/>`;
const lips = `<path d="M45.5 53.5q4.5 3.6 9 0q-4.5 1.2-9 0z" fill="#a3122e" stroke="#a3122e" stroke-width="1.2" stroke-linejoin="round"/>`;

/** Smoking : veste, chemise blanche, revers satinés, nœud papillon. */
function tux(jacket: string, tie: string, lapel = '#000') {
  return `<path d="M10 100c2-20 16-29 33-32l7 14 7-14c17 3 31 12 33 32z" fill="${jacket}"/>
  <path d="M43 68l7 14 7-14 3 32H40z" fill="#f7f3ea"/>
  <path d="M43 68l7 14-6 18h-6l-4-22z M57 68l-7 14 6 18h6l4-22z" fill="${lapel}" opacity=".55"/>
  <path d="M50 71l-7-4v8z M50 71l7-4v8z" fill="${tie}"/><circle cx="50" cy="71" r="1.8" fill="${tie}"/>
  <circle cx="50" cy="88" r="1.1" fill="#222"/><circle cx="50" cy="94" r="1.1" fill="#222"/>`;
}
/** Robe du soir : épaules (dorées comme le visage) + encolure de la robe. */
function gown(dress: string, extra = '') {
  return `<path d="M14 100c2-18 15-27 36-28 21 1 34 10 36 28z" fill="${SHADE}"/>
  <path d="M20 100c1-9 8-14 16-15 6 4 22 4 28 0 8 1 15 6 16 15z" fill="${dress}"/>${extra}`;
}

const AV: Record<AvatarId, string> = {
  // Le Classique : raie sur le côté, smoking noir
  m1: `${tux('#151515', '#111')}${head}
    <path d="M34.5 42c-1-14 8-21 17-20.5 10 .5 16 8 14.5 20-2.5-7-8-11-16-10-6 .5-11.5 4-15.5 10.5z" fill="#2b1a10"/>
    <path d="M52 22.5c-2 4-1 7 1 9" stroke="#4a3020" stroke-width="1.2" fill="none"/>${eyes}${smile}`,
  // Le Barbu : barbe fournie, lunettes rondes, smoking bleu nuit
  m2: `${tux('#1b2445', '#8c1027', '#0b1022')}${head}
    <path d="M35 40c0-12 7-18 15-18s15 6 15 18c-3-5-8-8-15-8s-12 3-15 8z" fill="#8a4a1c"/>
    <path d="M35.5 44c0 16 7 23 14.5 23s14.5-7 14.5-23c-3 7-7 10-14.5 10s-11.5-3-14.5-10z" fill="#8a4a1c"/>
    <path d="M44.5 55q5.5 3 11 0" fill="none" stroke="#f3d9a0" stroke-width="1.6" stroke-linecap="round"/>
    ${eyes}<circle cx="44" cy="45" r="5" fill="none" stroke="#1a1a1a" stroke-width="1.6"/><circle cx="56" cy="45" r="5" fill="none" stroke="#1a1a1a" stroke-width="1.6"/><path d="M49 45h2" stroke="#1a1a1a" stroke-width="1.6"/>`,
  // Le Magicien : haut-de-forme, monocle, moustache en guidon
  m3: `${tux('#151515', '#f7f3ea')}${head}
    <path d="M35 40c1-5 4-8 8-9h14c4 1 7 4 8 9z" fill="#3a3a3a"/>
    <rect x="35" y="9" width="30" height="24" rx="2" fill="#111"/><rect x="35" y="27" width="30" height="5" fill="#8c1027"/>
    <ellipse cx="50" cy="33" rx="22" ry="3.6" fill="#111"/>
    ${eyes}<circle cx="56" cy="45" r="5.2" fill="#fff" fill-opacity=".15" stroke="#e8c56a" stroke-width="1.6"/><path d="M60.5 48c2 6 1 12 5 18" stroke="#e8c56a" stroke-width=".9" fill="none"/>
    <path d="M50 51c-3-1-8-1-10 2-1 2-3 2-4 0 1 4 6 4 9 1 2-1 4-2 5-1 1-1 3 0 5 1 3 3 8 3 9-1-1 2-3 2-4 0-2-3-7-3-10-2z" fill="#2b1a10"/>
    <path d="M46 56q4 2.4 8 0" fill="none" stroke="${INK}" stroke-width="1.4" stroke-linecap="round"/>`,
  // Le Flambeur : crâne lisse, lunettes noires, veste bordeaux
  m4: `${tux('#6a0f22', '#111', '#2a0410')}${head}
    <ellipse cx="44" cy="31" rx="6" ry="3.5" fill="#fff" opacity=".28"/>
    <path d="M36.5 41.5h11.5l-1 6.5c-.5 2-2 3-4 3h-2.5c-2 0-3.5-1-4-3z M52 41.5h11.5l-1 6.5c-.5 2-2 3-4 3H56c-2 0-3.5-1-4-3z" fill="#111"/>
    <path d="M48 42.5h4" stroke="#111" stroke-width="1.6"/><path d="M39 43.5l3 0" stroke="#fff" stroke-width="1" opacity=".6"/>
    <path d="M45 54q6 3 10-1" fill="none" stroke="${INK}" stroke-width="1.6" stroke-linecap="round"/>
    <path d="M38 80q12 9 24 0" fill="none" stroke="#e8c56a" stroke-width="1.6" stroke-dasharray="2 1.4"/>`,
  // Le Crooner : banane volumineuse, smoking blanc, rose à la boutonnière
  m5: `${tux('#efe8d6', '#111', '#c9bfa4')}${head}
    <path d="M33 42c-3-8-1-18 7-22 4-6 14-8 21-3 7 3 9 11 7 19l-2 6c-1-8-7-12-16-12-9 0-14 4-17 12z" fill="#1c1c1c"/>
    <path d="M40 19c6-2 14-1 19 4" stroke="#444" stroke-width="1.4" fill="none"/>${eyes}${smile}
    <circle cx="34" cy="84" r="3.6" fill="#c8102e"/><circle cx="34" cy="84" r="1.6" fill="#7a0018"/><path d="M34 87.5l-1 4" stroke="#2f7d3c" stroke-width="1.4"/>`,
  // La Diva : longs cheveux ondulés, robe rouge, collier de perles
  f1: `<path d="M31 44c-4 12-6 28-2 44 4 4 10 4 14 2V60h14v30c4 2 10 2 14-2 4-16 2-32-2-44z" fill="#7a2a14"/>
    ${gown('#b3122e')}${head}
    <path d="M34 46c-2-16 7-24 16-24s18 8 16 24c-3-8-6-11-9-12-6 4-13 5-19 3-2 2-3 5-4 9z" fill="#7a2a14"/>
    ${eyes}${lashes}${lips}
    <path d="M40 72q10 8 20 0" fill="none" stroke="#fff6e5" stroke-width="2.4" stroke-dasharray=".1 3.2" stroke-linecap="round"/>`,
  // La Garçonne : carré plongeant noir à frange, bandeau à plume années 20
  f2: `${gown('#141414', '<path d="M22 100l3-6 3 6 3-6 3 6 3-6 3 6 3-6 3 6 3-6 3 6 3-6 3 6 3-6 3 6 3-6 3 6 3-6 3 6z" fill="#e8c56a"/>')}${head}
    <path d="M33 58c-3-14-2-36 17-36s20 22 17 36c-2 1-4 0-5-1l1-15c-6 0-17 0-24 0l1 15c-1 1-3 2-7 1z" fill="#111"/>
    <path d="M35 38h30" stroke="#e8c56a" stroke-width="2.4"/><circle cx="60" cy="38" r="2.4" fill="#e0354f"/>
    <path d="M61 37c4-6 8-12 8-20-4 3-7 10-8 20z" fill="#f7f3ea"/>
    ${eyes}${lashes}${lips}
    <path d="M42 70q8 26 16 0" fill="none" stroke="#fff6e5" stroke-width="2" stroke-dasharray=".1 3" stroke-linecap="round"/>`,
  // La Duchesse : chignon haut platine, boucles diamant, robe émeraude
  f3: `${gown('#0f6b4a')}${head}
    <circle cx="50" cy="18" r="8" fill="#e9e1cb"/><path d="M44 16q6-4 12 0" stroke="#c9bf9f" stroke-width="1.2" fill="none"/>
    <path d="M35 42c-1-13 6-19 15-19s16 6 15 19c-2-6-7-10-15-10s-13 4-15 10z" fill="#e9e1cb"/>
    <path d="M45 24l2.5-4 2.5 3 2.5-3 2.5 4" fill="none" stroke="#bfe9ff" stroke-width="1.4"/>
    ${eyes}${lashes}${lips}
    <path d="M35.5 50l-2 3.5 2 4 2-4z M64.5 50l-2 3.5 2 4 2-4z" fill="#dff6ff" stroke="#9ad8f0" stroke-width=".6"/>
    <path d="M42 68q8 4 16 0" fill="none" stroke="#9ad8f0" stroke-width="2.2"/>`,
  // La Star : queue de cheval haute, lunettes papillon, robe à paillettes argent
  f4: `${gown('#c9ced8', '<g fill="#fff"><circle cx="30" cy="94" r="1"/><circle cx="40" cy="90" r="1"/><circle cx="52" cy="95" r="1"/><circle cx="62" cy="91" r="1"/><circle cx="72" cy="95" r="1"/><circle cx="46" cy="98" r="1"/></g>')}
    <path d="M60 22c10-4 18 4 16 16-1 9-4 16-2 24-6-6-9-14-8-24 0-6-2-10-6-12z" fill="#3b2416"/>${head}
    <path d="M35 42c-1-13 6-20 15-20s16 7 15 20c-4-7-10-10-17-10-5 0-10 4-13 10z" fill="#3b2416"/>
    <path d="M37 42.5c2-2 8-2 10 0l-1 4.5c-1 1.6-6.5 1.6-8 0z M53 42.5c2-2 8-2 10 0l-1.5 4.5c-1.5 1.6-6.5 1.6-8 0z" fill="#3a0a2e" stroke="#e0354f" stroke-width="1.4"/>
    <path d="M37 42l-2.5-2.5M63 42l2.5-2.5" stroke="#e0354f" stroke-width="1.6" stroke-linecap="round"/>
    ${lips}`,
  // La Mystérieuse : coupe courte, bibi à voilette et plume, robe prune
  f5: `${gown('#5b2a86')}${head}
    <path d="M34.5 46c-2-15 5-24 15.5-24 11 0 17 8 15 21-1-6-4-9-8-9-3 3-9 5-15 4-4 1-6 4-7.5 8z" fill="#22263a"/>
    <ellipse cx="57" cy="27" rx="10" ry="4" fill="#111" transform="rotate(-14 57 27)"/>
    <path d="M63 24c6-8 12-10 16-9-3 2-9 6-14 11z" fill="#e0354f"/>
    <path d="M47 30l20 2-2 18-20-6z" fill="none" stroke="#111" stroke-width=".5" opacity=".7"/>
    <path d="M48 33l17 2M47 37l17 2M46 41l17 2M52 30l-2 16M57 31l-2 16M62 31l-2 17" stroke="#111" stroke-width=".5" opacity=".6"/>
    ${eyes}${lashes}${lips}
    <circle cx="50" cy="72" r="2.6" fill="#e8c56a"/><path d="M44 69q6 4 12 0" fill="none" stroke="#e8c56a" stroke-width="1"/>`,
};

export function avatarSvg(id: AvatarId) {
  // léger zoom pour que tête + épaules remplissent bien la pastille ronde
  return `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><g transform="translate(50 60) scale(1.2) translate(-50 -58)">${AV[id]}</g></svg>`;
}

const escAttr = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Pastille ronde d'avatar (HTML). `color` = couleur du joueur (fond + liseré). */
export function avatarHtml(avatar: string | undefined, color = '#e8c56a', size = 32, extraClass = '') {
  ensureCss();
  let inner = '';
  if (avatar?.startsWith('photo:')) inner = `<img src="${escAttr(avatar.slice(6))}" alt="" draggable="false" />`;
  else if (avatar?.startsWith(DREAM_TEAM_PREFIX) && isDreamTeamFile(avatar.slice(DREAM_TEAM_PREFIX.length)))
    inner = `<img src="${escAttr(DREAM_TEAM_URL + encodeURIComponent(avatar.slice(DREAM_TEAM_PREFIX.length)))}" alt="" draggable="false" loading="lazy" decoding="async" />`;
  else inner = avatarSvg(isAvatarId(avatar ?? '') ? (avatar as AvatarId) : 'm1');
  return `<span class="cz-av ${extraClass}" style="--avc:${escAttr(color)};width:${size}px;height:${size}px">${inner}</span>`;
}

let cssDone = false;
function ensureCss() {
  if (cssDone || typeof document === 'undefined') return;
  cssDone = true;
  const st = document.createElement('style');
  st.id = 'cz-av-css';
  st.textContent = `.cz-av{display:inline-block;flex:none;vertical-align:middle;border-radius:50%;overflow:hidden;position:relative;
    background:radial-gradient(circle at 50% 32%,color-mix(in srgb,var(--avc) 70%,#fff 12%),color-mix(in srgb,var(--avc) 45%,#14040a) 75%);
    box-shadow:0 0 0 2px var(--avc),0 0 0 3px rgba(0,0,0,.45),0 2px 6px rgba(0,0,0,.4)}
  .cz-av svg,.cz-av img{display:block;width:100%;height:100%;object-fit:cover}`;
  document.head.appendChild(st);
}
