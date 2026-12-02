// Mode soft côté écrans : bascule les libellés et réécrit au vol tous les textes affichés.
import { setSoftLabels } from '../../shared/game-data.ts';
import { softText } from '../../shared/soft-text.ts';

let soft = false;
let observer: MutationObserver | null = null;
let root: HTMLElement | null = null;

export const isSoft = () => soft;

function fixNode(n: Node) {
  if (n.nodeType === Node.TEXT_NODE) {
    if (n.parentElement?.closest('[data-nosoft]')) return;
    const t = n.nodeValue ?? '';
    const r = softText(t);
    if (r !== t) n.nodeValue = r;
    return;
  }
  if (n.nodeType !== Node.ELEMENT_NODE) return;
  const el = n as HTMLElement;
  if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.closest('[data-nosoft]')) return;
  const title = el.getAttribute?.('title');
  if (title) {
    const r = softText(title);
    if (r !== title) el.setAttribute('title', r);
  }
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let t: Node | null;
  while ((t = walker.nextNode())) fixNode(t);
}

/** Active / coupe le mode soft sur la page (appelé à chaque état reçu). */
export function applySoft(on: boolean, el: HTMLElement = document.body) {
  root = el;
  if (on === soft && (observer || !on)) return;
  soft = on;
  setSoftLabels(on);
  document.documentElement.classList.toggle('soft', on);
  if (on && !observer) {
    observer = new MutationObserver((muts) => {
      if (!soft) return;
      for (const m of muts) {
        if (m.type === 'characterData') fixNode(m.target);
        else m.addedNodes.forEach(fixNode);
      }
    });
    observer.observe(root, { childList: true, subtree: true, characterData: true });
    fixNode(root);
  }
  if (!on && observer) {
    observer.disconnect();
    observer = null;
  }
}

/** Pour les textes dessinés (Pixi) : réécrit seulement en mode soft. */
export const sx = (s: string) => (soft ? softText(s) : s);
