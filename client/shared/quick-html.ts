// Billets et verres à cocktail en HTML/CSS (règles, TV, téléphone).
import { BILL_COLORS, bottle } from '../../shared/quick.ts';

let cssDone = false;
function ensureCss() {
  if (cssDone || typeof document === 'undefined') return;
  cssDone = true;
  const st = document.createElement('style');
  st.textContent = `
  .cz-bill{position:relative;display:inline-flex;align-items:center;justify-content:center;flex:none;border-radius:6px;overflow:hidden;
    background:
      radial-gradient(circle at 80% 50%,transparent 0 18%,rgba(255,255,255,.16) 18.5% 19.5%,transparent 20% 25%,rgba(255,255,255,.12) 25.5% 26.5%,transparent 27%),
      repeating-radial-gradient(circle at 80% 50%,rgba(0,0,0,.07) 0 1px,transparent 1px 4px),
      repeating-linear-gradient(60deg,rgba(255,255,255,.09) 0 1px,transparent 1px 5px),
      repeating-linear-gradient(-60deg,rgba(0,0,0,.06) 0 1px,transparent 1px 5px),
      linear-gradient(135deg,color-mix(in srgb,var(--bc) 85%,#fff),var(--bc) 55%,color-mix(in srgb,var(--bc) 70%,#000));
    box-shadow:inset 0 0 0 2px rgba(255,255,255,.35),inset 0 0 0 5px rgba(0,0,0,.12),inset 0 0 0 6px rgba(255,255,255,.18),0 2px 5px rgba(0,0,0,.4);
    font-family:Righteous,Trebuchet MS,sans-serif;color:#1d1406;text-shadow:0 1px 0 rgba(255,255,255,.5)}
  /* filigrane : médaillon ovale à rayures avec un ♣ */
  .cz-bill::before{content:'♣';position:absolute;left:9%;top:20%;bottom:20%;width:23%;border-radius:50%;
    display:grid;place-items:center;font-size:.55em;color:rgba(0,0,0,.16);text-shadow:none;
    background:repeating-radial-gradient(ellipse,rgba(255,255,255,.32) 0 1px,rgba(255,255,255,.18) 1px 3px);
    box-shadow:0 0 0 1px rgba(255,255,255,.35)}
  /* valeur répétée dans le coin, en petit */
  .cz-bill::after{content:attr(data-v);position:absolute;right:7%;top:9%;font-size:.3em;line-height:1;opacity:.7}
  .cz-bill b{position:relative;font-weight:400}
  .cz-bundle{position:relative;display:inline-block}
  .cz-bundle .cz-bill{position:absolute;left:0}
  .cz-glass{position:relative;display:inline-flex;flex-direction:column-reverse;flex:none;vertical-align:bottom;
    border:3px solid rgba(255,255,255,.75);border-top:none;border-radius:0 0 14% 14%/0 0 10% 10%;
    background:linear-gradient(90deg,rgba(255,255,255,.08),rgba(255,255,255,.22) 30%,rgba(255,255,255,.05));overflow:hidden;
    box-shadow:0 4px 10px rgba(0,0,0,.4)}
  .cz-glass i{display:block;flex:1;border-top:1px solid rgba(255,255,255,.25)}
  .cz-glass i.empty{background:transparent;border-top-color:transparent}
  .cz-glass i.ghost{opacity:.28}`;
  document.head.appendChild(st);
}

export function billHtml(v: number, w = 90) {
  ensureCss();
  const h = Math.round(w * 0.5);
  return `<span class="cz-bill" data-v="${v}" style="--bc:${BILL_COLORS[v] ?? '#aaa'};width:${w}px;height:${h}px;font-size:${Math.round(h * 0.55)}px"><b>${v} €</b></span>`;
}

/** Liasse : 3 billets un peu décalés. */
export function bundleHtml(v: number, w = 90) {
  ensureCss();
  const h = Math.round(w * 0.5);
  return `<span class="cz-bundle" style="width:${w + 8}px;height:${h + 8}px">${[0, 1, 2]
    .map((k) => `<span style="position:absolute;left:${k * 4}px;top:${8 - k * 4}px">${billHtml(v, w)}</span>`)
    .join('')}</span>`;
}

/**
 * Verre à cocktail : `layers` du bas vers le haut (ids de bouteilles), `slots` = nombre de couches du verre.
 * `ghost` = couches attendues affichées en transparence (modèle à suivre).
 */
export function glassHtml(layers: string[], slots: number, w = 60, ghost: string[] = []) {
  ensureCss();
  const h = Math.round(w * 1.5);
  const cells = Array.from({ length: slots }, (_, i) => {
    const id = layers[i] ?? ghost[i];
    if (!id) return '<i class="empty"></i>';
    return `<i class="${layers[i] ? '' : 'ghost'}" style="background:${bottle(id)?.glass ?? '#888'}"></i>`;
  }).join('');
  return `<span class="cz-glass" style="width:${w}px;height:${h}px">${cells}</span>`;
}
