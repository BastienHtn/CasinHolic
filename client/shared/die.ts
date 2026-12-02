// Petit dé en HTML/CSS (TV, téléphone, règles) : 3×3 cases, points aux bonnes places.
const PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

let cssDone = false;
function ensureCss() {
  if (cssDone || typeof document === 'undefined') return;
  cssDone = true;
  const st = document.createElement('style');
  st.textContent = `.cz-die{display:inline-grid;grid-template:repeat(3,1fr)/repeat(3,1fr);flex:none;vertical-align:middle;
    background:linear-gradient(160deg,#fffdf6,#e9e1cc);border-radius:22%;box-shadow:inset 0 -3px 0 rgba(0,0,0,.18),0 2px 6px rgba(0,0,0,.45);padding:9%;box-sizing:border-box}
  .cz-die i{display:block;margin:14%;border-radius:50%}
  .cz-die i.on{background:radial-gradient(circle at 35% 35%,#555,#111)}
  .cz-die.red i.on{background:radial-gradient(circle at 35% 35%,#ff5a6e,#a3122e)}`;
  document.head.appendChild(st);
}

/** Dé montrant n (1..6). Les 1 et 4 ont des points rouges, comme en Asie. */
export function dieHtml(n: number, size = 32) {
  ensureCss();
  const on = PIPS[n] ?? [];
  const red = n === 1 || n === 4;
  return `<span class="cz-die ${red ? 'red' : ''}" style="width:${size}px;height:${size}px">${Array.from({ length: 9 }, (_, i) => `<i class="${on.includes(i) ? 'on' : ''}"></i>`).join('')}</span>`;
}

export const diceHtml = (d: number[], size = 32, gap = 6) => `<span style="display:inline-flex;gap:${gap}px;vertical-align:middle">${d.map((n) => dieHtml(n, size)).join('')}</span>`;
