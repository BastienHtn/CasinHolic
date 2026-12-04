// Logo animé Casinholic : une petite machine à sous (3 rouleaux + levier) qui se lance toutes les 5 s.
// Symboles : bière, vin, soda. De temps en temps : jackpot, étincelles discrètes et tremblement rapide.
// La taille suit la font-size du conteneur (tout est en em).

type Sym = 'beer' | 'wine' | 'soda';
const SYMS: Sym[] = ['beer', 'wine', 'soda'];

export const ICONS: Record<Sym, string> = {
  beer: `<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M27 15h3.5a4 4 0 0 1 4 4v5a4 4 0 0 1-4 4H27" fill="none" stroke="#f3dc9c" stroke-width="3"/><rect x="8" y="13" width="20" height="22" rx="3.5" fill="#f2a516" stroke="#f3dc9c" stroke-width="2"/><path d="M13 18v13M18 18v13M23 18v13" stroke="#ffd36b" stroke-width="2" opacity=".55"/><path d="M6.5 14.5a4.2 4.2 0 0 1 4-6.3 5.3 5.3 0 0 1 8.4-1.4 5.2 5.2 0 0 1 8.2 2.3 3.6 3.6 0 0 1 1.4 5.4z" fill="#fffaf0"/></svg>`,
  wine: `<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M10.5 4.5h19c0 10.5-2.3 17.5-9.5 17.5S10.5 15 10.5 4.5z" fill="rgba(255,255,255,.22)" stroke="#ecebf3" stroke-width="1.8"/><path d="M11.6 11h16.8c-.7 6.4-3.2 11-8.4 11s-7.7-4.6-8.4-11z" fill="#a3172f"/><path d="M20 22v10.5" stroke="#ecebf3" stroke-width="2.4"/><path d="M13 35.5h14" stroke="#ecebf3" stroke-width="3" stroke-linecap="round"/><path d="M14.6 7.5c0 4 1 7 2.2 9.4" stroke="#fff" stroke-width="1.5" opacity=".75" fill="none" stroke-linecap="round"/></svg>`,
  soda: `<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M23.5 3.5l-2.8 8.5M23.5 3.5h5.5" stroke="#fff" stroke-width="2.6" stroke-linecap="round" fill="none"/><rect x="8.5" y="11" width="23" height="4.2" rx="2.1" fill="#f3f3f3"/><path d="M10.8 15.2h18.4l-2.5 20.3H13.3z" fill="#d42a3c"/><path d="M11.8 22h16.4l-.6 5.2H12.4z" fill="#fff"/><circle cx="20" cy="24.6" r="1.7" fill="#d42a3c"/></svg>`,
};

const CSS = `
.cz-logo{display:inline-flex;align-items:center;gap:1.1em;line-height:1;user-select:none}
.cz-logo.col{flex-direction:column;gap:.7em}
.cz-machine{position:relative;width:7.4em;height:7.2em;flex:none}
.cz-shake{position:absolute;inset:0}
.cz-top{position:absolute;left:.6em;right:1.5em;top:0;height:1.3em;border-radius:1.2em 1.2em .2em .2em;background:linear-gradient(180deg,#f7e2a3,#c99a3c);box-shadow:inset 0 -.12em 0 #8a6420;display:flex;align-items:center;justify-content:space-evenly;padding:0 .35em}
.cz-top i{width:.34em;height:.34em;border-radius:50%;background:#fff6cf;box-shadow:0 0 .3em #ffe7a0;opacity:.45;animation:cz-bulb .9s infinite}
.cz-top i:nth-child(even){animation-delay:-.45s}
/* ampoules qui chassent : animation CSS pure (avant, un minuteur changeait leurs classes toutes les 450 ms, ce qui
   faisait redessiner tout le panneau autour du logo à chaque fois : très coûteux sur les petites TV) */
@keyframes cz-bulb{0%{opacity:.45}16.7%,50%{opacity:1}66.7%,100%{opacity:.45}}
/* rouleaux, levier, tremblement : couches permanentes, pour ne rien redessiner autour quand ils bougent */
.cz-strip,.cz-arm,.cz-shake{will-change:transform}
.cz-body{position:absolute;left:0;right:1.0em;top:1.15em;bottom:0;border-radius:.7em;background:linear-gradient(160deg,#a5162f 0%,#7a0c20 55%,#560614 100%);border:.16em solid #d8b15a;box-shadow:inset 0 .15em 0 rgba(255,255,255,.18),0 .25em .6em rgba(0,0,0,.45)}
.cz-window{position:absolute;left:.42em;right:.42em;top:.55em;height:2.55em;border-radius:.35em;background:#2a0710;border:.12em solid #d8b15a;display:flex;gap:.14em;padding:.14em;box-shadow:inset 0 .2em .4em rgba(0,0,0,.6)}
.cz-reel{position:relative;flex:1;overflow:hidden;border-radius:.2em;background:linear-gradient(180deg,#d9ccb0,#fffaf0 30%,#fffaf0 70%,#d9ccb0)}
.cz-logo *{box-sizing:border-box}
.cz-strip{position:absolute;inset:0}
.cz-cell{height:100%;display:grid;place-items:center}
.cz-cell svg{width:1.55em;height:1.55em;filter:drop-shadow(0 .06em .04em rgba(0,0,0,.35))}
.cz-reel.spin .cz-strip{filter:blur(.04em)}
.cz-cell img{display:block;width:2.17em;height:2.17em;margin:-.31em}
.cz-window::after{content:'';position:absolute;left:.1em;right:.1em;top:50%;height:.07em;background:rgba(179,18,58,.55);pointer-events:none}
.cz-window.win{animation:cz-glow .9s ease-out}
.cz-tray{position:absolute;left:1.2em;right:1.2em;bottom:.55em;height:.75em;border-radius:.2em .2em .4em .4em;background:#2a0710;border:.1em solid #d8b15a}
.cz-plate{position:absolute;left:.9em;right:.9em;bottom:1.55em;height:.5em;border-radius:.15em;background:linear-gradient(90deg,#c99a3c,#f7e2a3,#c99a3c);opacity:.9}
.cz-lever{position:absolute;right:0;top:2.1em;width:1.3em;height:3.3em;perspective:6em}
.cz-lever-base{position:absolute;left:0;bottom:0;width:.75em;height:1.15em;border-radius:.2em;background:linear-gradient(180deg,#8f8f8f,#4d4d4d);border:.08em solid #d8b15a}
.cz-arm{position:absolute;left:.3em;bottom:.85em;width:.22em;height:2.2em;transform-origin:50% 100%}
.cz-stick{position:absolute;inset:0;border-radius:.11em;background:linear-gradient(90deg,#9a9a9a,#f2f2f2,#9a9a9a)}
.cz-knob{position:absolute;left:50%;top:-.5em;width:.75em;height:.75em;margin-left:-.375em;border-radius:50%;background:radial-gradient(circle at 35% 30%,#ff8e99,#d2213a 55%,#7d0d1c)}
.cz-sparks{position:absolute;left:45%;top:48%;width:0;height:0;pointer-events:none}
.cz-spark{position:absolute;left:0;top:0;width:.22em;height:.22em;margin:-.11em;border-radius:50%;background:#fff3c4;box-shadow:0 0 .35em .08em #ffd25e}
.cz-word{font-family:'Limelight','Righteous',serif;font-size:var(--cz-word,2.9em);letter-spacing:.04em;color:#f3d98d;text-shadow:0 .05em 0 #7a5a17,0 0 .35em rgba(243,217,141,.35);white-space:nowrap}
.cz-word b{font-weight:400;color:#e0354f;text-shadow:0 .05em 0 #5a0714,0 0 .35em rgba(224,53,79,.35)}
/* relief : la machine est un meuble extrudé (tranches vers le bas à droite), le mot est en lettres épaisses */
.cz-top{box-shadow:inset 0 -.12em 0 #8a6420,inset 0 .08em 0 rgba(255,255,255,.55),.07em .05em 0 #a87b23,.14em .1em 0 #8a6420,.21em .15em 0 #6b4a10,.28em .2em 0 #4e350a}
.cz-body{box-shadow:inset 0 .15em 0 rgba(255,255,255,.22),inset -.2em -.25em .5em rgba(0,0,0,.35),.07em .05em 0 #a87b23,.14em .1em 0 #5e0716,.21em .15em 0 #4a0511,.28em .2em 0 #38030c,.35em .25em 0 #2a0209,.4em .55em .7em rgba(0,0,0,.55)}
.cz-window{box-shadow:inset .12em .25em .35em rgba(0,0,0,.75),inset -.05em -.05em 0 rgba(255,255,255,.12)}
.cz-tray{box-shadow:inset .1em .18em .25em rgba(0,0,0,.8)}
.cz-plate{box-shadow:.04em .05em 0 #8a6420}
.cz-lever-base{box-shadow:.06em .05em 0 #3a3a3a,.12em .1em 0 #2a2a2a,.18em .15em 0 #1c1c1c}
.cz-stick{box-shadow:.05em .04em 0 #5a5a5a}
.cz-knob{box-shadow:.05em .06em 0 #5a0714,.1em .12em .15em rgba(0,0,0,.45)}
/* enseigne néon : tubes presque blancs, halo coloré, petit grésillement de temps en temps */
.cz-word{color:#fff4d6;letter-spacing:.06em;text-shadow:0 0 .03em #fff,0 0 .08em #ffe08a,.012em .012em 0 #ffd36a,.024em .022em 0 #c98a2a,.036em .032em 0 #a06a18,.048em .042em 0 #7a4c10,.06em .052em 0 #55340a,.08em .07em .06em rgba(0,0,0,.55),0 0 .18em #ffbf3c,0 0 .38em #ff9d1e,0 0 .7em rgba(255,140,20,.8),0 0 1.2em rgba(255,120,0,.55),0 0 2em rgba(255,110,0,.35)}
.cz-word b{color:#ffe6ee;text-shadow:0 0 .03em #fff,0 0 .08em #ff8fb0,.012em .012em 0 #ff7aa0,.024em .022em 0 #c8164a,.036em .032em 0 #9a0c36,.048em .042em 0 #730826,.06em .052em 0 #4e0418,.08em .07em .06em rgba(0,0,0,.55),0 0 .18em #ff3d75,0 0 .38em #ff1659,0 0 .7em rgba(255,20,90,.8),0 0 1.2em rgba(255,0,80,.55),0 0 2em rgba(255,0,80,.35);animation:cz-flick 7s linear infinite}
.cz-word b i{font-style:normal;animation:cz-flick2 11s linear infinite}
@keyframes cz-flick{0%,90%,100%{opacity:1}91%{opacity:.35}91.6%{opacity:1}92.4%{opacity:.5}93%{opacity:1}}
@keyframes cz-flick2{0%,60%,100%{opacity:1}61%{opacity:.25}62%{opacity:.9}63.5%{opacity:.3}64%{opacity:1}}
.cz-body{border-color:#ffd9e4;box-shadow:inset 0 .15em 0 rgba(255,255,255,.22),inset -.2em -.25em .5em rgba(0,0,0,.35),inset 0 0 .35em rgba(255,61,117,.55),0 0 .12em #ff3d75,0 0 .35em #ff1659,0 0 .8em rgba(255,20,90,.45),.07em .05em 0 #a87b23,.14em .1em 0 #5e0716,.21em .15em 0 #4a0511,.28em .2em 0 #38030c,.4em .5em .7em rgba(0,0,0,.5)}
.cz-top{box-shadow:inset 0 -.12em 0 #8a6420,inset 0 .08em 0 rgba(255,255,255,.55),0 0 .12em #ffd76a,0 0 .4em rgba(255,191,60,.6),.07em .05em 0 #a87b23,.14em .1em 0 #8a6420,.21em .15em 0 #6b4a10}
.cz-top i{background:#fffbe6;box-shadow:0 0 .2em #fff,0 0 .45em #ffd76a,0 0 .8em #ffb52e}
.cz-window{border-color:#fff1c4;box-shadow:inset .12em .25em .35em rgba(0,0,0,.75),0 0 .1em #ffd76a,0 0 .3em rgba(255,191,60,.7)}
@media (prefers-reduced-motion: reduce){.cz-word b,.cz-word b i,.cz-top i{animation:none}}
@keyframes cz-glow{0%{box-shadow:inset 0 .2em .4em rgba(0,0,0,.6),0 0 0 rgba(255,210,94,0)}25%{box-shadow:inset 0 .2em .4em rgba(0,0,0,.6),0 0 .9em .2em rgba(255,210,94,.75)}100%{box-shadow:inset 0 .2em .4em rgba(0,0,0,.6),0 0 0 rgba(255,210,94,0)}}
`;

function injectCss() {
  if (document.getElementById('cz-logo-css')) return;
  const s = document.createElement('style');
  s.id = 'cz-logo-css';
  s.textContent = CSS;
  document.head.appendChild(s);
}

const rnd = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];

// Symboles des rouleaux convertis UNE fois en images (ombre portée comprise, plus une version floue pour la rotation).
// Avant, chaque lancer faisait recalculer à chaque image le flou de toute la bande (jusqu'à 22 symboles) et leurs
// ombres en filtre : invisible sur PC, mais ça faisait chuter les images/s des petites TV pendant toute la rotation.
// Le rendu est le même ; tant que les images ne sont pas prêtes, on garde les SVG et le flou CSS.
type Baked = { sharp: string; blur: string };
let baked: Record<Sym, Baked> | null = null;
let baking = false;
function bakeIcons() {
  if (baking) return;
  baking = true;
  const S = 200; // taille du symbole dans l'image (px) ; 1,55 em à l'écran
  const u = S / 1.55; // 1 em en px
  const P = Math.round(0.2 * S); // marge pour l'ombre et le flou : image = 2,17 em, recentrée par marge négative
  const W = S + 2 * P;
  const toUrl = (c: HTMLCanvasElement) => new Promise<string>((res, rej) => c.toBlob((b) => (b ? res(URL.createObjectURL(b)) : rej()), 'image/png'));
  (async () => {
    const out = {} as Record<Sym, Baked>;
    for (const s of SYMS) {
      const img = new Image();
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(ICONS[s].replace('<svg ', `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" `));
      await img.decode();
      const a = document.createElement('canvas');
      a.width = a.height = W;
      const ga = a.getContext('2d')!;
      // = filter:drop-shadow(0 .06em .04em rgba(0,0,0,.35))
      ga.shadowColor = 'rgba(0,0,0,.35)';
      ga.shadowOffsetY = 0.06 * u;
      ga.shadowBlur = 0.04 * u;
      ga.drawImage(img, P, P, S, S);
      const b = document.createElement('canvas');
      b.width = b.height = W;
      const gb = b.getContext('2d')!;
      gb.filter = `blur(${0.04 * u}px)`; // = filter:blur(.04em) de la bande pendant la rotation
      gb.drawImage(a, 0, 0);
      out[s] = { sharp: await toUrl(a), blur: await toUrl(b) };
    }
    baked = out;
  })().catch(() => {});
}

const cell = (s: Sym, blur = false) =>
  baked ? `<div class="cz-cell"><img alt="" src="${baked[s][blur ? 'blur' : 'sharp']}"></div>` : `<div class="cz-cell">${ICONS[s]}</div>`;

export interface LogoOptions {
  layout?: 'row' | 'col';
  wordmark?: boolean;
  /** Intervalle entre deux lancers (ms). */
  every?: number;
  /** Probabilité d'un jackpot à chaque lancer. */
  jackpotChance?: number;
}

/** Monte le logo dans `host`. Renvoie une fonction pour l'arrêter. */
export function mountLogo(host: HTMLElement, opts: LogoOptions = {}) {
  injectCss();
  bakeIcons();
  const { layout = 'row', wordmark = true, every = 5000, jackpotChance = 0.22 } = opts;
  const start: Sym[] = ['beer', 'wine', 'soda'];
  host.innerHTML = `<div class="cz-logo ${layout === 'col' ? 'col' : ''}" role="img" aria-label="Casinholic">
    <div class="cz-machine"><div class="cz-shake">
      <div class="cz-top">${'<i></i>'.repeat(5)}</div>
      <div class="cz-body">
        <div class="cz-window">${start.map((s) => `<div class="cz-reel"><div class="cz-strip">${cell(s)}</div></div>`).join('')}</div>
        <div class="cz-plate"></div><div class="cz-tray"></div>
      </div>
      <div class="cz-lever"><div class="cz-lever-base"></div><div class="cz-arm"><div class="cz-stick"></div><div class="cz-knob"></div></div></div>
      <div class="cz-sparks"></div>
    </div></div>
    ${wordmark ? '<div class="cz-word">CA$IN<b>HOL<i>I</i>C</b></div>' : ''}
  </div>`;
  const root = host.querySelector('.cz-logo') as HTMLElement;
  const shake = root.querySelector('.cz-shake') as HTMLElement;
  const win = root.querySelector('.cz-window') as HTMLElement;
  const reels = [...root.querySelectorAll('.cz-reel')] as HTMLElement[];
  const arm = root.querySelector('.cz-arm') as HTMLElement;
  const sparks = root.querySelector('.cz-sparks') as HTMLElement;
  let current = [...start];
  let alive = true;
  let timers: number[] = [];
  let loop = 0;
  const later = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms));

  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  function spin() {
    if (!root.isConnected) return stop(); // logo retiré de la page : on libère les minuteurs
    if (!alive || document.hidden) return;
    const jackpot = Math.random() < jackpotChance;
    let result: Sym[];
    if (jackpot) {
      const s = rnd(SYMS);
      result = [s, s, s];
    } else {
      do result = [rnd(SYMS), rnd(SYMS), rnd(SYMS)];
      while (result[0] === result[1] && result[1] === result[2]);
    }
    arm.animate([{ transform: 'rotateX(0deg)' }, { transform: 'rotateX(165deg)' }, { transform: 'rotateX(0deg)' }], { duration: 420, easing: 'ease-in-out' });
    reels.forEach((reel, i) => {
      const strip = reel.querySelector('.cz-strip') as HTMLElement;
      const n = 9 + i * 4;
      const seq: Sym[] = [current[i], ...Array.from({ length: n }, () => rnd(SYMS)), result[i]];
      // images prêtes : symboles déjà floutés, pas de filtre ; sinon flou CSS de la bande
      strip.innerHTML = seq.map((x) => cell(x, true)).join('');
      const h = reel.clientHeight;
      const dur = 750 + i * 320;
      if (!baked) reel.classList.add('spin');
      const anim = strip.animate([{ transform: 'translateY(0)' }, { transform: `translateY(${-(seq.length - 1) * h}px)` }], {
        duration: dur,
        delay: 180,
        easing: 'cubic-bezier(.15,.55,.25,1.12)',
        fill: 'forwards',
      });
      anim.onfinish = () => {
        reel.classList.remove('spin');
        strip.innerHTML = cell(result[i]);
        anim.cancel();
        if (i === reels.length - 1 && jackpot) celebrate();
      };
    });
    current = result;
  }

  function celebrate() {
    win.classList.remove('win');
    void win.offsetWidth;
    win.classList.add('win');
    shake.animate(
      [{ transform: 'translate(0,0)' }, { transform: 'translate(-.05em,.03em) rotate(-1deg)' }, { transform: 'translate(.05em,-.03em) rotate(1deg)' }, { transform: 'translate(-.04em,0) rotate(-.6deg)' }, { transform: 'translate(.03em,.02em)' }, { transform: 'translate(0,0)' }],
      { duration: 280, easing: 'linear' },
    );
    for (let k = 0; k < 12; k++) {
      const s = document.createElement('span');
      s.className = 'cz-spark';
      sparks.appendChild(s);
      const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.3;
      const d = 2.2 + Math.random() * 2.4;
      const anim = s.animate(
        [
          { transform: 'translate(0,0) scale(1)', opacity: 1 },
          { transform: `translate(${Math.cos(a) * d}em, ${Math.sin(a) * d}em) scale(.2)`, opacity: 0 },
        ],
        { duration: 320 + Math.random() * 220, easing: 'cubic-bezier(.1,.8,.3,1)' },
      );
      anim.onfinish = () => s.remove();
    }
  }

  if (!reduced) {
    later(1200, spin);
    loop = window.setInterval(spin, every);
  }

  function stop() {
    alive = false;
    clearInterval(loop);
    timers.forEach(clearTimeout);
    timers = [];
  }
  return stop;
}
