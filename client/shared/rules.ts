import { LIMITS, SOFT_CULSEC, type GameId } from '../../shared/game-data.ts';
import { diceHtml, dieHtml } from './die.ts';
import { billHtml, bundleHtml, glassHtml } from './quick-html.ts';
import { BOTTLES, QUICK_PRIZE } from '../../shared/quick.ts';

/**
 * Règles illustrées de chaque mini-jeu, pensées pour des débutants : 3 ou 4 étapes, une idée par étape,
 * phrases courtes, pas de jargon (ou expliqué).
 * `visual` = petite scène HTML (classes .rv-*) affichée en grand sur la TV ; `short` = texte du téléphone.
 * `RULES` vaut pour les deux modes (le mode soft réécrit les textes en jetons, shared/soft-text.ts),
 * sauf Roulette, Sic Bo et Course : `RULES` = mode soft (mises libres), `ALCOHOL` = mode alcool (un seul pari de 1).
 */
export interface RuleStep { icon: string; title: string; short: string; visual: string }

const phone = (inner: string) => `<div class="rv-phone"><div class="rv-notch"></div>${inner}</div>`;
const arrow = (label = '') => `<div class="rv-arrow"><span>➜</span>${label ? `<small>${label}</small>` : ''}</div>`;
const win = (t: string) => `<div class="rv-tag win">${t}</div>`;
const lose = (t: string) => `<div class="rv-tag lose">${t}</div>`;
const chip = (n: number | string, color = '#e0354f') => `<span class="rv-chip" style="--cc:${color}">${n}</span>`;
const cell = (label: string, cls = '', extra = '') => `<span class="rv-cell ${cls}">${label}${extra}</span>`;
const col = (...x: string[]) => `<div class="rv-col">${x.join('')}</div>`;
const card = (r: string, su: string) => `<span class="rv-card ${su === '♥' || su === '♦' ? 'red' : ''} ${r === '?' ? 'back' : ''}">${r === '?' ? '' : r}<small>${su}</small></span>`;
const big = (e: string) => `<div class="rv-big">${e}</div>`;
/**
 * Issues d'un jeu en mini-tableau : une ligne par issue, la valeur alignée à droite.
 * Téléphone : une colonne ; TV : 2 colonnes (3 au-delà de 4 issues) pour ne pas allonger la diapo. `intro` = phrase avant le tableau.
 */
const odds = (intro: string, rows: [string, string][], outro = '') =>
  `${intro ? `<span class="rv-odds-in">${intro}</span>` : ''}<span class="rv-odds" style="--c:${rows.length > 4 ? 3 : 2};--r:${Math.ceil(rows.length / (rows.length > 4 ? 3 : 2))}">${rows.map(([l, v]) => `<span class="o"><span>${l}</span><b${v.length <= 14 ? ' class="nw"' : ''}>${v.replace(/ (?=\S+$)/, '&nbsp;')}</b></span>`).join('')}</span>${outro ? `<span class="rv-odds-out">${outro}</span>` : ''}`;
const cap = (t: string) => `<div class="rv-cap">${t}</div>`;

// ------------------------------------------------------------ étapes communes
const rouletteGrid = (c: string) =>
  phone(`<div class="rv-grid">${cell('ROUGE', 'red', c)}${cell('NOIR', 'black')}${cell('PAIR')}${cell('17', 'black')}${cell('1re 12')}${cell('0', 'green')}</div><div class="rv-btn">Valider ✔</div>`);
const sicboGrid = (c: string) => phone(`<div class="rv-grid">${cell('PETIT')}${cell('GRAND')}${cell('TOTAL 10', 'black', c)}${cell('TRIPLE', 'red')}</div><div class="rv-btn">Valider ✔</div>`);
const hnum = (n: number, c: string) => `<i class="hnum" style="--hc:${c}">${n}</i>`;
const horses = (soft: boolean, amounts = '') =>
  phone(`<div class="rv-horses"><span>${hnum(1, '#3ddc97')} Mojito <b>${soft ? '×1' : '1 🍺'}</b></span><span class="on">${hnum(4, '#ffe66d')} Petit Jaune <b>${soft ? '×3' : '3 🍺'}</b></span><span>${hnum(6, '#ff8fab')} Rosé <b>${soft ? '×4' : '4 🍺'}</b></span></div>${amounts}`);

/** Mode alcool : Roulette, Sic Bo et Course se jouent avec UN seul pari de 1 (gain = la cote, perdu = rien / 1 au cheval). */
const ALCOHOL: Partial<Record<GameId, RuleStep[]>> = {
  roulette: [
    {
      icon: '🎯',
      title: 'Choisis UN pari',
      short: 'Sur ton écran, choisis une case : une couleur, pair ou impair, un groupe de numéros ou un numéro précis. Un seul pari par tour.',
      visual: `<div class="rv">${rouletteGrid(chip('✔'))}${arrow('1 pari')}${col(big('🎡'), cap('Tout le monde parie<br>en même temps'))}</div>`,
    },
    {
      icon: '📈',
      title: 'Plus c’est risqué, plus tu distribues',
      short: odds('Si ta case sort, tu distribues :', [
        ['Rouge, noir, pair, impair, 1–18, 19–36', '1 🍺'],
        ['Une douzaine ou une colonne (12 numéros)', '2 🍺'],
        ['Un sixain (6 numéros)', '4 🍺'],
        ['Un seul numéro', 'CUL SEC + 👑'],
      ]),
      visual: `<div class="rv rv-ladder">
        <div class="rv-step" style="--h:1">${cell('ROUGE', 'red')}<b>1 🍺</b><small>1 chance sur 2</small></div>
        <div class="rv-step" style="--h:2">${cell('2e 12')}<b>2 🍺</b><small>1 sur 3</small></div>
        <div class="rv-step" style="--h:3">${cell('13-18')}<b>4 🍺</b><small>1 sur 6</small></div>
        <div class="rv-step" style="--h:4">${cell('17', 'black')}<b class="cs">CUL SEC 🥃</b><small>1 sur 37</small></div></div>`,
    },
    {
      icon: '🎡',
      title: 'La bille décide',
      short: 'Ta case sort : tu DISTRIBUES tes gorgées. Sinon : rien à boire. Si le 0 sort, tout le monde perd (sauf un pari sur le 0).',
      visual: `<div class="rv">${col(cell('2e 12', '', chip('✔')), cap('pari sur la 2e douzaine'))}${arrow()}
        ${col(`<div class="rv-ball red">14</div>`, win('14 sort :<br>tu DONNES 2 🍺'))}
        ${col(`<div class="rv-ball black">8</div>`, lose('8 sort :<br>rien à boire'))}</div>`,
    },
  ],
  sicbo: [
    {
      icon: '🎲',
      title: 'Choisis UN pari',
      short: 'Le croupier va lancer 3 dés. Sur ton écran, choisis un seul pari sur le résultat.',
      visual: `<div class="rv">${sicboGrid(chip('✔'))}${arrow('1 pari')}${col(`<div class="rv-cup shake">${diceHtml([5, 2, 6], 30, 3)}</div>`, cap('3 dés dans le gobelet'))}</div>`,
    },
    {
      icon: '📈',
      title: 'Plus c’est rare, plus tu distribues',
      short: odds('Si ton pari sort, tu distribues :', [
        ['Petit, Grand, Pair, Impair', '1 🍺'],
        ['Un chiffre', '1 🍺 par dé'],
        ['Un double (2 dés identiques)', '4 🍺'],
        ['Un total exact', '2 à 5 🍺'],
        ['Un triple, total 4 ou 17', 'CUL SEC'],
      ], 'Petit = total 4 à 10, Grand = 11 à 17. Ces 4 paris sont perdus si les 3 dés sont pareils.'),
      visual: `<div class="rv rv-ladder">
        <div class="rv-step" style="--h:1"><b>1 🍺</b><small>Petit · Grand<br>Pair · Impair</small></div>
        <div class="rv-step" style="--h:2"><b>1 🍺 / dé</b><small>un chiffre ${dieHtml(5, 26)}</small></div>
        <div class="rv-step" style="--h:3"><b>2 à 5 🍺</b><small>total exact<br>double ${diceHtml([6, 6], 22, 3)} : 4</small></div>
        <div class="rv-step" style="--h:4"><b class="cs">CUL SEC 🥃</b><small>triple ${diceHtml([3, 3, 3], 20, 3)}<br>ou total 4 / 17</small></div></div>`,
    },
    {
      icon: '🎯',
      title: 'Gagné ou rien',
      short: 'Ton pari sort : tu DISTRIBUES ses gorgées. Sinon : rien à boire.',
      visual: `<div class="rv">${col(cell('TOTAL 14', '', chip('✔')), cap('pari sur le total 14'))}${arrow()}
        ${col(diceHtml([6, 3, 5], 46, 6), win('6 + 3 + 5 = 14 :<br>tu DONNES 3 🍺'))}
        ${col(diceHtml([1, 2, 4], 46, 6), lose('7 :<br>rien à boire'))}</div>`,
    },
  ],
  course: [
    {
      icon: '🏇',
      title: 'Choisis ton cheval',
      short: 'Sur ton écran, choisis un des 6 chevaux. Un seul cheval par course.',
      visual: `<div class="rv">${horses(false)}${arrow()}${col(big('🏁'), cap('La course part quand<br>tout le monde a choisi'))}</div>`,
    },
    {
      icon: '📊',
      title: 'Regarde la cote',
      short: odds('À côté de chaque cheval : ce que tu distribues s’il gagne.', [
        ['Les favoris', '1 🍺'],
        ['Les outsiders', '2 à 4 🍺'],
        ['Le tocard', 'CUL SEC'],
      ]),
      visual: `<div class="rv rv-ladder">
        <div class="rv-step" style="--h:1"><b>1 🍺</b><small>favori</small></div>
        <div class="rv-step" style="--h:2"><b>2 🍺</b><small>bonne chance</small></div>
        <div class="rv-step" style="--h:3"><b>4 🍺</b><small>outsider</small></div>
        <div class="rv-step" style="--h:4"><b class="cs">CUL SEC 🥃</b><small>le tocard</small></div></div>`,
    },
    {
      icon: '🥇',
      title: 'Ton cheval gagne ?',
      short: odds('', [['Ton cheval gagne', 'tu DISTRIBUES sa cote'], ['Il perd', 'tu bois 1 🍺']]),
      visual: `<div class="rv">${col(cap('cheval à 3 🍺'), big('🐎'))}${arrow()}${col(win('1er :<br>tu DONNES 3 🍺'), lose('perdu :<br>tu bois 1 🍺'))}</div>`,
    },
  ],
};

export const RULES: Record<GameId, RuleStep[]> = {
  // mode soft (mises libres en jetons) ; le mode alcool est dans ALCOHOL
  roulette: [
    {
      icon: '💰',
      title: 'Mise tes jetons',
      short: `Sur ton écran, pose tes jetons sur une ou plusieurs cases (${LIMITS.rouletteBet} max par case, ${LIMITS.rouletteTotal} par tour). Tout le monde mise en même temps.`,
      visual: `<div class="rv">${rouletteGrid(chip(2))}${arrow()}${col(big('🎡'), cap('Tout le monde mise<br>en même temps'))}</div>`,
    },
    {
      icon: '📈',
      title: 'Plus c’est risqué, plus ça paie',
      short: odds('Si ta case sort, tu gagnes ta mise × :', [
        ['Rouge, noir, pair, impair, 1–18, 19–36', '×1'],
        ['Une douzaine ou une colonne (12 numéros)', '×2'],
        ['Un sixain (6 numéros)', '×4'],
        ['Un seul numéro', `×${SOFT_CULSEC}`],
      ]),
      visual: `<div class="rv rv-ladder">
        <div class="rv-step" style="--h:1">${cell('ROUGE', 'red')}<b>×1</b><small>1 chance sur 2</small></div>
        <div class="rv-step" style="--h:2">${cell('2e 12')}<b>×2</b><small>1 sur 3</small></div>
        <div class="rv-step" style="--h:3">${cell('13-18')}<b>×4</b><small>1 sur 6</small></div>
        <div class="rv-step" style="--h:4">${cell('17', 'black')}<b>×${SOFT_CULSEC}</b><small>1 sur 37</small></div></div>`,
    },
    {
      icon: '🎡',
      title: 'La bille décide',
      short: 'Ta case sort : tu gagnes ta mise × le gain. Sinon : tu perds ta mise.',
      visual: `<div class="rv">${col(cell('ROUGE', 'red', chip(2)), cap('2 jetons sur Rouge'))}${arrow()}
        ${col(`<div class="rv-ball red">14</div>`, win('Rouge sort :<br>+2 jetons'))}
        ${col(`<div class="rv-ball black">8</div>`, lose('Noir sort :<br>−2 jetons'))}</div>`,
    },
    {
      icon: '🔒',
      title: 'Attention au zéro',
      short: 'Si le 0 sort, tes paris rouge, noir, pair, impair… vont en prison et sont rejoués au tour suivant : gagné = tu récupères ta mise, perdu = tu en perds le double.',
      visual: `<div class="rv">${col(`<div class="rv-ball green">0</div>`, cap('Le zéro sort…'))}${arrow()}
        ${col(cell('ROUGE', 'red', chip('🔒', '#555')), cap('ta mise part en prison'))}${arrow('tour suivant')}
        ${col(win('Rouge : mise<br>récupérée'), lose('Sinon :<br>−2× la mise'))}</div>`,
    },
  ],
  slots: [
    {
      icon: '🕹️',
      title: 'À ton tour, tire le levier',
      short: 'Chacun son tour : glisse le levier vers le bas sur ton écran, les rouleaux tournent sur la télé.',
      visual: `<div class="rv">${phone(`<div class="rv-lever"><div class="knob"></div><div class="stick"></div></div><div class="rv-cap">⬇ glisse !</div>`)}${arrow()}${col(big('🎰'), cap('Les rouleaux tournent<br>sur la télé'))}</div>`,
    },
    {
      icon: '💰',
      title: 'Remplis ta cagnotte',
      short: odds('Ce que ton tirage met dans ta cagnotte :', [
        ['2 symboles identiques', '+1 🍺'],
        ['3 symboles identiques', '+2 à +6 🍺'],
        ['777', 'tu voles la moitié de la cagnotte du 1er'],
        ['🍺🍺', 'tu bois 1 🍺'],
        ['🍺🍺🍺', 'tu bois 2 🍺'],
        ['💀💀💀', 'CUL SEC'],
      ]),
      visual: `<div class="rv rv-pay">
        <div class="rv-reels">🍒🍒🍒</div><b class="g">+2 🍺</b><div class="rv-reels">🔔🔔🔔</div><b class="g">+4 🍺</b>
        <div class="rv-reels">💎💎💎</div><b class="g">+6 🍺</b><div class="rv-reels seven">777</div><b class="g">JACKPOT</b>
        <div class="rv-reels">🍺🍺 ✗</div><b class="r">bois 1 🍺</b><div class="rv-reels">💀💀💀</div><b class="r">CUL SEC</b></div>`,
    },
    {
      icon: '👍',
      title: 'Les autres parient',
      short: 'Au tour d’un autre, vote 👍 gagné ou 👎 perdu. 3 bons pronos d’affilée = 1 gorgée à distribuer. Te tromper ne coûte rien.',
      visual: `<div class="rv">${phone('<div class="rv-vote"><span class="up">👍</span><span class="down">👎</span></div>')}${arrow()}${col(win('3 bons d’affilée :<br>+1 à distribuer'), lose('Mauvais pari :<br>rien à boire'))}</div>`,
    },
    {
      icon: '🎲',
      title: 'Quitte ou double, puis distribution',
      short: 'Après un gain, tu peux jouer à pile ou face : pile = gain doublé, face = tu bois ce gain. À la fin, chacun distribue sa cagnotte EN SECRET.',
      visual: `<div class="rv">${col(`<div class="rv-coin">×2</div>`, cap('pile : gain ×2'))}${col(`<div class="rv-coin dark">💀</div>`, cap('face : tu le bois'))}${arrow('à la fin')}${col(big('🤫'), cap('distribution secrète<br>de ta cagnotte'))}</div>`,
    },
  ],
  bouchon: [
    {
      icon: '💰',
      title: 'Mise 1 ou 2 gorgées',
      short: `Sur ton écran, choisis ta mise (1 à ${LIMITS.bouchonBet} gorgées) et valide.`,
      visual: `<div class="rv">${phone(`<div class="rv-amounts">${chip(1, '#555')}${chip(2)}</div><div class="rv-btn">Valider ✔</div>`)}${arrow()}${col(big('🍾'), cap('Une bouteille<br>bien secouée…'))}</div>`,
    },
    {
      icon: '👆',
      title: 'Garde le pouce appuyé',
      short: 'Pose ton pouce sur l’écran avant le départ (sinon tu bois 1 gorgée) et ne lâche pas : le multiplicateur monte (×1, ×2, ×5…).',
      visual: `<div class="rv">${phone('<div class="rv-thumb">👆</div><div class="rv-cap">appuie et tiens</div>')}${arrow()}${col('<div class="rv-mult">×1.00 <span>→</span> ×2.40 <span>→</span> ×4.10</div>', cap('la bouteille tremble de plus en plus'))}</div>`,
    },
    {
      icon: '💥',
      title: 'Lâche avant que ça saute !',
      short: odds('', [
        ['Tu lâches à temps', 'tu DISTRIBUES mise × multiplicateur'],
        ['Le bouchon saute avant', 'tu BOIS ta mise'],
        ['Le dernier à lâcher', `+${LIMITS.daredevilBonus} en bonus 😎`],
      ]),
      visual: `<div class="rv">${col('<div class="rv-mult small">Lâché à ×2.5</div>', win('mise 2 × 2.5 :<br>tu DONNES 5 🍺'))}${col(big('💥'), cap('POP !'))}${col('<div class="rv-mult small">Encore appuyé…</div>', lose('mise 2 :<br>tu BOIS 2 🍺'))}</div>`,
    },
  ],
  course: [
    {
      icon: '🏇',
      title: 'Choisis ton cheval',
      short: `Sur ton écran, mise 1 à ${LIMITS.courseBet} jetons sur un des 6 chevaux.`,
      visual: `<div class="rv">${horses(true, `<div class="rv-amounts">${chip(1, '#555')}${chip(2)}${chip(3, '#555')}</div>`)}${arrow()}${col(big('🏁'), cap('La course part quand<br>tout le monde a parié'))}</div>`,
    },
    {
      icon: '📊',
      title: 'Regarde la cote',
      short: odds('Gain = ta mise × la cote du cheval :', [
        ['Les favoris', '×1'],
        ['Les outsiders', '×2 à ×4'],
        ['Le tocard', `×${SOFT_CULSEC}`],
      ]),
      visual: `<div class="rv rv-ladder">
        <div class="rv-step" style="--h:1"><b>×1</b><small>favori</small></div>
        <div class="rv-step" style="--h:2"><b>×2</b><small>bonne chance</small></div>
        <div class="rv-step" style="--h:3"><b>×4</b><small>outsider</small></div>
        <div class="rv-step" style="--h:4"><b>×${SOFT_CULSEC}</b><small>le tocard</small></div></div>`,
    },
    {
      icon: '🥇',
      title: 'Ton cheval gagne ?',
      short: 'Il gagne : tu gagnes ta mise × la cote. Il perd : tu perds ta mise.',
      visual: `<div class="rv">${col(cap('2 jetons sur un cheval ×3'), big('🐎'))}${arrow()}${col(win('1er :<br>+6 jetons'), lose('perdu :<br>−2 jetons'))}</div>`,
    },
  ],
  blackjack: [
    {
      icon: '🃏',
      title: 'Approche-toi de 21',
      short: 'Tu reçois 2 cartes. Figures = 10, As = 1 ou 11. Le but : faire plus que la banque sans dépasser 21. Pas de mise.',
      visual: `<div class="rv">${col(`<div class="rv-hand">${card('K', '♠')}${card('7', '♥')}</div>`, cap('toi : 17'))}${col(`<div class="rv-hand">${card('9', '♣')}${card('?', '')}</div>`, cap('la banque'))}</div>`,
    },
    {
      icon: '👆',
      title: 'Carte ou Stop ?',
      short: 'À ton tour, sur ton écran : CARTE pour piocher, STOP pour t’arrêter. Plus de 21 : perdu.',
      visual: `<div class="rv">${phone('<div class="rv-bjbtns"><span class="hit">CARTE</span><span class="stand">STOP</span></div>')}${arrow()}${col(`<div class="rv-hand">${card('10', '♠')}${card('6', '♥')}${card('4', '♦')}</div>`, win('20 : bien joué'))}${col(`<div class="rv-hand">${card('K', '♣')}${card('5', '♦')}${card('9', '♠')}</div>`, lose('24 : perdu'))}</div>`,
    },
    {
      icon: '🏦',
      title: 'Bats la banque',
      short: odds('La banque joue en dernier : elle tire jusqu’à 17, puis continue tant que quelqu’un la dépasse, quitte à sauter.', [
        ['Tu la bats', 'tu DISTRIBUES 1 🍺'],
        ['Égalité ou perdu', 'rien'],
      ]),
      visual: `<div class="rv">${col(`<div class="rv-hand">${card('9', '♣')}${card('8', '♥')}</div>`, cap('banque : 17'))}${arrow()}${col(cap('toi 19'), win('tu DONNES 1 🍺'))}${col(cap('toi 17'), '<div class="rv-tag">égalité :<br>rien</div>')}${col(cap('toi 15'), lose('perdu :<br>rien'))}</div>`,
    },
    {
      icon: '⭐',
      title: 'Black Jack = 3 gorgées',
      short: 'As + 10 ou figure avec tes 2 premières cartes : BLACK JACK, tu DISTRIBUES 3 gorgées.',
      visual: `<div class="rv">${col(`<div class="rv-hand">${card('A', '♠')}${card('K', '♥')}</div>`, win('BLACK JACK :<br>tu DONNES 3 🍺'))}</div>`,
    },
  ],
  // mode soft (mises libres en jetons) ; le mode alcool est dans ALCOHOL
  sicbo: [
    {
      icon: '💰',
      title: 'Mise tes jetons',
      short: `Le croupier va lancer 3 dés. Sur ton écran, mise sur le résultat (${LIMITS.sicboBet} jetons max par case, ${LIMITS.sicboTotal} par lancer).`,
      visual: `<div class="rv">${sicboGrid(chip(2))}${arrow()}${col(`<div class="rv-cup shake">${diceHtml([5, 2, 6], 30, 3)}</div>`, cap('3 dés dans le gobelet'))}</div>`,
    },
    {
      icon: '📈',
      title: 'Plus c’est rare, plus ça paie',
      short: odds('Si ton pari sort, tu gagnes ta mise × :', [
        ['Petit, Grand, Pair, Impair', '×1'],
        ['Un chiffre', '×1 par dé'],
        ['Un double (2 dés identiques)', '×4'],
        ['Un total exact', '×2 à ×5'],
        ['Un triple, total 4 ou 17', `×${SOFT_CULSEC}`],
      ], 'Petit = total 4 à 10, Grand = 11 à 17. Ces 4 paris sont perdus si les 3 dés sont pareils.'),
      visual: `<div class="rv rv-ladder">
        <div class="rv-step" style="--h:1"><b>×1</b><small>Petit · Grand<br>Pair · Impair</small></div>
        <div class="rv-step" style="--h:2"><b>×1 / dé</b><small>un chiffre ${dieHtml(5, 26)}</small></div>
        <div class="rv-step" style="--h:3"><b>×2 à ×5</b><small>total exact<br>double ${diceHtml([6, 6], 22, 3)} ×4</small></div>
        <div class="rv-step" style="--h:4"><b>×${SOFT_CULSEC}</b><small>triple ${diceHtml([3, 3, 3], 20, 3)}<br>ou total 4 / 17</small></div></div>`,
    },
    {
      icon: '🎯',
      title: 'Gagné ou perdu',
      short: 'Ton pari sort : tu gagnes ta mise × le gain. Sinon : tu perds ta mise.',
      visual: `<div class="rv">${col(cell('GRAND', '', chip(2)), cap('2 jetons sur Grand'))}${arrow()}
        ${col(diceHtml([6, 3, 5], 46, 6), win('14 :<br>+2 jetons'))}
        ${col(diceHtml([1, 2, 4], 46, 6), lose('7 :<br>−2 jetons'))}</div>`,
    },
  ],
  pachinko: [
    {
      icon: '🔮',
      title: 'Chacun son tour, 10 billes',
      short: 'À ton tour, pose le doigt sur la molette de ton écran : une bille part toutes les 1,5 s.',
      visual: `<div class="rv">${phone('<div class="rv-slider"><span></span></div><div class="rv-cap" style="font-size:13px">molette de puissance</div>')}${arrow('1 bille / 1,5 s')}${col('<div class="rv-pachi"><i></i><i></i><i></i><b></b></div>', cap('le plateau à clous'))}</div>`,
    },
    {
      icon: '🎚️',
      title: 'Dose ta puissance',
      short: 'La puissance bouge toute seule autour de ta molette : trop faible, la bille retombe ; trop forte, elle file. Garde le doigt dessus : si tu lâches, la molette retombe à zéro !',
      visual: `<div class="rv">${col('<div class="rv-slider big"><span class="wob"></span></div>', cap('ça bouge tout seul…'))}${arrow()}${col(lose('trop faible :<br>0 pt'), '<div class="rv-tag">bien dosé :<br>vers les tulipes</div>')}</div>`,
    },
    {
      icon: '🌷',
      title: 'Vise les tulipes',
      short: odds('', [
        ['Grande tulipe', '15 pts'],
        ['Petites tulipes', '6 pts'],
        ['Cases du bas', '1 à 5 pts'],
        ['Trous noirs', '0 pt'],
      ]),
      visual: `<div class="rv rv-pay"><span class="rv-tulip big">🌷</span><b class="g">15 pts</b><span class="rv-tulip">🌷</span><b class="g">6 pts</b>
        <span class="rv-slots"><i>1</i><i>3</i><i class="x">0</i><i>5</i><i class="x">0</i><i>3</i><i>1</i></span><b>cases du bas</b></div>`,
    },
    {
      icon: '🏆',
      title: 'Le meilleur distribue',
      short: 'Quand tout le monde a joué, le meilleur score DISTRIBUE 3 gorgées. Les autres : rien.',
      visual: `<div class="rv rv-ladder">
        <div class="rv-step" style="--h:1"><b>2e</b><small>rien</small></div>
        <div class="rv-step" style="--h:4"><b>🥇</b><small>donne 3 🍺</small></div>
        <div class="rv-step" style="--h:1"><b>3e</b><small>rien</small></div></div>`,
    },
  ],
  guichet: [
    {
      icon: '🤵',
      title: 'Le croupier annonce une somme',
      short: 'Une somme s’affiche, par exemple 37 €. Tout le monde joue en même temps.',
      visual: `<div class="rv">${col(big('🤵'), cap('« Ça fera 37 € ! »'))}${arrow()}${col(`<div class="rv-mult">37 €</div>`)}</div>`,
    },
    {
      icon: '👆',
      title: 'GLISSE les billets, ne tape pas',
      short: 'Pose le doigt sur une liasse en bas et FAIS-LA GLISSER jusqu’au comptoir en haut : un simple appui ne fait rien. Continue jusqu’à la somme exacte. Trop ? Touche un billet posé pour le reprendre.',
      visual: `<div class="rv">${phone(`<div class="rv-cap" style="font-size:12px">comptoir</div><div style="display:flex;gap:3px;flex-wrap:wrap;justify-content:center">${billHtml(20, 44)}${billHtml(10, 44)}${billHtml(5, 44)}${billHtml(2, 44)}</div><div class="rv-cap" style="font-size:20px;color:var(--gold)">37 €</div><div style="display:flex;gap:4px">${bundleHtml(50, 40)}${bundleHtml(10, 40)}${bundleHtml(1, 40)}</div>`)}${arrow('glisse vers le haut')}${col(big('💵'), lose('un appui<br>ne fait rien'))}</div>`,
    },
    {
      icon: '⚡',
      title: 'Le plus rapide gagne',
      short: `Le premier qui pose la somme exacte DISTRIBUE ${QUICK_PRIZE} gorgée. Les autres : rien.`,
      visual: `<div class="rv">${col(cap('1er · 2,4 s'), win(`tu DONNES ${QUICK_PRIZE} 🍺`))}${col(cap('les autres'), '<div class="rv-tag">rien</div>')}</div>`,
    },
  ],
  bar: [
    {
      icon: '🧑',
      title: 'Regarde la commande sur la télé',
      short: 'Le cocktail à servir s’affiche seulement sur la télé : des couches de couleur, à verser du BAS vers le HAUT.',
      visual: `<div class="rv">${col(big('🧑'), cap('« Comme ça, s’il vous plaît ! »'))}${arrow()}${col(glassHtml(['jus', 'rhum', 'curacao'], 3, 70), cap('orange → jaune → bleu'))}</div>`,
    },
    {
      icon: '🍾',
      title: 'GLISSE les bouteilles dans l’ordre',
      short: 'Pose le doigt sur une bouteille et FAIS-LA GLISSER jusqu’au verre : un simple appui ne fait rien. Verse de la couche du bas à celle du haut. Elles changent de place à chaque cocktail. Une erreur : verre à refaire.',
      visual: `<div class="rv">${phone(`${glassHtml(['jus', 'rhum'], 3, 46, ['jus', 'rhum', 'curacao'])}<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:4px">${BOTTLES.map((b) => `<span style="width:30px;height:30px;border-radius:8px;background:${b.color};border:2px solid #fff3"></span>`).join('')}</div>`)}${arrow('glisse vers le verre')}${col(lose('mauvaise couche :<br>verre à refaire'))}</div>`,
    },
    {
      icon: '⚡',
      title: 'Le premier servi gagne',
      short: `Le premier à servir le cocktail parfait DISTRIBUE ${QUICK_PRIZE} gorgée. Les autres : rien.`,
      visual: `<div class="rv">${col(glassHtml(['coca', 'vodka', 'whisky', 'rhum'], 4, 60), win(`1er : tu DONNES ${QUICK_PRIZE} 🍺`))}${col(cap('les autres'), '<div class="rv-tag">rien</div>')}</div>`,
    },
  ],
};

/** Mode soft : la machine à sous ne fait pas boire, 🍺 et 💀 coûtent des jetons. */
const SOFT_STEPS: Partial<Record<GameId, Record<number, Partial<RuleStep>>>> = {
  slots: {
    1: {
      short: odds('Ce que donne ton tirage :', [
        ['2 symboles identiques', '+1 en cagnotte'],
        ['3 symboles identiques', '+2 à +6 en cagnotte'],
        ['777', 'tu voles la moitié de la cagnotte du 1er'],
        ['Chaque 🍺', '−1'],
        ['💀💀💀', '−½ cagnotte'],
      ]),
      visual: `<div class="rv rv-pay">
        <div class="rv-reels">🍒🍒🍒</div><b class="g">+2</b><div class="rv-reels">🔔🔔🔔</div><b class="g">+4</b>
        <div class="rv-reels">💎💎💎</div><b class="g">+6</b><div class="rv-reels seven">777</div><b class="g">JACKPOT</b>
        <div class="rv-reels">🍺 ✗ ✗</div><b class="r">−1</b><div class="rv-reels">💀💀💀</div><b class="r">−½</b></div>`,
    },
    2: { visual: `<div class="rv">${phone('<div class="rv-vote"><span class="up">👍</span><span class="down">👎</span></div>')}${arrow()}${col(win('3 bons d’affilée :<br>+1 jeton'), lose('raté :<br>−1 jeton'))}</div>` },
    3: { visual: `<div class="rv">${col(`<div class="rv-coin">×2</div>`, cap('pile : gain ×2'))}${col(`<div class="rv-coin dark">💀</div>`, cap('face : gain perdu'))}${arrow('à la fin')}${col(big('💰'), cap('ta cagnotte rejoint<br>ton total de jetons'))}</div>` },
  },
};

/** Règles d'un jeu selon le mode (Roulette, Sic Bo et Course diffèrent en mode alcool : un seul pari de 1). */
export const rulesFor = (g: GameId, soft = false) =>
  soft ? RULES[g].map((s, i) => ({ ...s, ...(SOFT_STEPS[g]?.[i] ?? {}) })) : (ALCOHOL[g] ?? RULES[g]);
