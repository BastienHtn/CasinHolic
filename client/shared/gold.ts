// Écritures dorées « or poli » : le dégradé est découpé dans les lettres (background-clip: text), ce qui rendrait
// les emojis invisibles. On les entoure donc d'un <span class="emo"> qui les redessine normalement.
// Un seul MutationObserver, qui ne regarde que les nœuds ajoutés : coût négligeable.

/** Doit rester aligné sur les sélecteurs « or poli » de host.css / play.css. */
const GOLD = '.gold-shine, h1.gold, h2.gold, .board h1, .i2-head h1, .intro h1, .dist h1, .hud-title, .settings-card h2, .join-card h2, .title';
const EMOJI = /(\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic})*)/u;
const EMOJI_G = new RegExp(EMOJI.source, 'gu');

function wrapIn(el: Element) {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const todo: Text[] = [];
  let n: Node | null;
  while ((n = walker.nextNode())) if (EMOJI.test(n.nodeValue ?? '') && !(n.parentElement?.classList.contains('emo'))) todo.push(n as Text);
  for (const t of todo) {
    const frag = document.createDocumentFragment();
    for (const part of (t.nodeValue ?? '').split(EMOJI_G)) {
      if (!part) continue;
      if (EMOJI.test(part)) {
        const s = document.createElement('span');
        s.className = 'emo';
        s.textContent = part;
        frag.appendChild(s);
      } else frag.appendChild(document.createTextNode(part));
    }
    t.replaceWith(frag);
  }
}

function scan(node: Node) {
  if (node.nodeType === Node.TEXT_NODE) {
    const host = node.parentElement?.closest(GOLD);
    if (host) wrapIn(host);
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const el = node as Element;
  const host = el.closest(GOLD);
  if (host) return wrapIn(host);
  el.querySelectorAll(GOLD).forEach(wrapIn);
}

export function initGoldText(root: HTMLElement = document.body) {
  scan(root);
  new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.type === 'characterData') scan(m.target);
      else m.addedNodes.forEach(scan);
    }
  }).observe(root, { childList: true, subtree: true, characterData: true });
}
