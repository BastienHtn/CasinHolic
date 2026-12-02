// Mode soft (sans alcool) : réécrit les textes « gorgées » en « jetons ».
// Une seule table de remplacements, utilisée par le serveur (toasts) et les écrans (TV, téléphone, textes Pixi).
import { SOFT_CULSEC } from './game-data.ts';

const X = `×${SOFT_CULSEC}`;

/** Remplacements, appliqués dans l'ordre (les plus précis d'abord). */
const RULES: [RegExp, string | ((...m: string[]) => string)][] = [
  // phrases entières
  [/CHIPS = GORGÉES · PLEIN = CUL SEC \+ PATRON 👑/g, `1 JETON = 1 POINT · PLEIN = ${X} LA MISE`],
  [/1 jeton = 1 gorgée/g, '1 jeton = 1 point'],
  [/chacun distribue sa cagnotte EN SECRET/g, 'ta cagnotte s’ajoute à ton total de jetons'],
  [/, puis distribution/g, ''],
  [/Le podium distribue/g, 'Le podium rapporte'],
  [/Raté ! \+1 gorgée/g, 'Raté ! −1 jeton'],
  [/ et les boit/g, ''],
  [/à distribuer/g, 'en bonus'],
  [/Cul sec à imposer et immunité/g, `gain ${X} la mise`],
  [/PLEIN ! Cul sec à imposer/g, `PLEIN ! Gain ${X} la mise`],
  // culs secs → gros multiplicateur
  [/ ?\+ immunité 👑/g, ''],
  [/CUL SEC à imposer/g, `GAIN ${X}`],
  [/(?:paie )?un CUL SEC 🥃/g, `paie ${X}`],
  [/🥃 ?CUL SEC|CUL SEC ?🥃|CUL SEC|Cul sec|cul sec/g, X],
  [/🥃/g, X],
  // verbes
  [/\b([Tt])u distribues\b/g, (_m, t) => `${t}u gagnes`],
  [/\bDISTRIBUES\b/g, 'GAGNES'],
  [/\bDISTRIBUE\b/g, 'GAGNE'],
  [/\b([Tt])u donnes\b/g, (_m, t) => `${t}u gagnes`],
  [/\bDONNES\b/g, 'GAGNES'],
  [/\b([Tt])u bois\b/g, (_m, t) => `${t}u perds`],
  [/\btu la bois\b/g, 'tu la perds'],
  [/\bBOIS\b/g, 'PERDS'],
  [/\bbois\b/g, 'perds'],
  [/boi\(ven\)t/g, 'perd(ent)'],
  [/\bboit la moitié\b/g, 'perd la moitié'],
  [/\bdonne (\d+)/g, '+$1'],
  [/\bboit (\d+)/g, '−$1'],
  [/\bboit\b/g, 'perd'],
  // unités
  [/GORGÉES/g, 'JETONS'],
  [/Gorgées/g, 'Jetons'],
  [/gorgées/g, 'jetons'],
  [/gorgée/g, 'jeton'],
  [/(\d|jetons?)\s*🍺/g, '$1 💰'],
  [/^(\s*)🍺(\s*)$/g, '$1💰$2'],
];

const QUICK = /gorg|GORG|boi|BOI|distribu|DISTRIBU|donne|DONNE|CUL SEC|[Cc]ul sec|🥃|🍺|immunité|Raté !/;

export function softText(s: string) {
  if (!s || !QUICK.test(s)) return s;
  let out = s;
  for (const [re, by] of RULES) out = out.replace(re, by as any);
  return out;
}
