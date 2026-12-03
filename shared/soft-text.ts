// Mode soft (sans alcool) : réécrit les textes « gorgées » en « jetons ».
// Une seule table de remplacements, utilisée par le serveur (toasts) et les écrans (TV, téléphone, textes Pixi).
import { SOFT_CULSEC } from './game-data.ts';

const X = `×${SOFT_CULSEC}`;

/** Remplacements, appliqués dans l'ordre (les plus précis d'abord). */
const RULES: [RegExp, string | ((...m: string[]) => string)][] = [
  // phrases entières
  // mode alcool : une mise perdue ne se boit pas (sauf forfait) ; en soft, les jetons misés partent
  [/mise perdue, rien à boire/g, 'tu perds ta mise'],
  [/Mise perdue, rien à boire/g, 'Tu perds ta mise'],
  [/tu bois 1 gorgée \(peu importe la mise\)/g, 'tu perds ta mise'],
  [/tu bois 1 🍺 \(peu importe la mise\)/g, 'tu perds ta mise'],
  [/🍺🍺 \(2 ou 3 bières\) = tu bois 1 tout de suite · 💀💀💀 = CUL SEC/g, '🍺 = −1 par bière · 💀💀💀 = −½ cagnotte'],
  [/CHIPS = GORGÉES · PLEIN = CUL SEC \+ PATRON 👑/g, `1 JETON = 1 POINT · PLEIN = ${X} LA MISE`],
  [/1 jeton = 1 gorgée/g, '1 jeton = 1 point'],
  [/chacun distribue sa cagnotte EN SECRET/g, 'ta cagnotte s’ajoute à ton total de jetons'],
  [/, puis distribution/g, ''],
  [/Le podium distribue/g, 'Le podium rapporte'],
  [/Le meilleur distribue/g, 'Le meilleur gagne'],
  [/Pour l’honneur : rien à boire si tu te trompes\./g, 'Mauvais pari : −1 jeton.'],
  [/Te tromper ne coûte rien\./g, 'Mauvais pari : −1 jeton.'],
  [/te tromper ne coûte rien/g, 'un mauvais pari coûte 1 jeton'],
  [/Mauvais pari :<br>rien à boire/g, 'Mauvais pari :<br>−1 jeton'],
  [/Raté ! \+1 gorgée/g, 'Raté ! −1 jeton'],
  [/Raté… rien à boire 😮‍💨/g, 'Raté ! −1 jeton'],
  [/🔮 3 bons pronos d’affilée = 1 gorgée à distribuer/g, '🔮 3 bons pronos d’affilée = +1 jeton'],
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

const QUICK = /rien à boire|ne coûte rien|peu importe|gorg|GORG|boi|BOI|distribu|DISTRIBU|donne|DONNE|CUL SEC|[Cc]ul sec|🥃|🍺|immunité|Raté !/;

export function softText(s: string) {
  if (!s || !QUICK.test(s)) return s;
  let out = s;
  for (const [re, by] of RULES) out = out.replace(re, by as any);
  return out;
}
