import { LIMITS, type GameId } from '../../shared/game-data.ts';
import { diceHtml, dieHtml } from './die.ts';
import { billHtml, bundleHtml, glassHtml } from './quick-html.ts';
import { BOTTLES, QUICK_PRIZE } from '../../shared/quick.ts';

/**
 * Règles illustrées de chaque mini-jeu.
 * `visual` = petite scène HTML (classes .rv-*) affichée en grand sur la TV ; `short` = texte du téléphone.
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

export const RULES: Record<GameId, RuleStep[]> = {
  roulette: [
    {
      icon: '💰',
      title: 'Mise tes gorgées',
      short: `Pose des jetons sur ton tél : 1 jeton = 1 gorgée (${LIMITS.rouletteBet} max par case, ${LIMITS.rouletteTotal} par tour).`,
      visual: `<div class="rv">${phone(`<div class="rv-grid">${cell('ROUGE', 'red', chip(2))}${cell('NOIR', 'black')}${cell('PAIR')}${cell('17', 'black')}${cell('1re 12')}${cell('0', 'green')}</div><div class="rv-btn">Valider ✔</div>`)}
        ${arrow('1 jeton = 1 gorgée')}${col(big('🎡'), `<div class="rv-cap">Tout le monde mise<br>en même temps</div>`)}</div>`,
    },
    {
      icon: '🎯',
      title: 'La bille décide',
      short: 'Ta case sort : tu DISTRIBUES ta mise × le gain. Sinon : mise perdue, rien à boire.',
      visual: `<div class="rv">${col(cell('ROUGE', 'red', chip(2)), `<div class="rv-cap">2 gorgées sur Rouge</div>`)}${arrow()}
        ${col(`<div class="rv-ball red">14</div>`, win('Rouge sort :<br>tu DONNES 2 🍺'))}
        ${col(`<div class="rv-ball black">8</div>`, lose('Noir sort :<br>mise perdue, rien à boire'))}</div>`,
    },
    {
      icon: '📈',
      title: 'Plus c’est risqué, plus ça paie',
      short: 'Chances simples ×1 · Douzaines ×2 · Sixains ×4 · Plein (un numéro) = CUL SEC + immunité 👑',
      visual: `<div class="rv rv-ladder">
        <div class="rv-step" style="--h:1">${cell('ROUGE', 'red')}<b>×1</b><small>1 chance sur 2</small></div>
        <div class="rv-step" style="--h:2">${cell('2e 12')}<b>×2</b><small>1 sur 3</small></div>
        <div class="rv-step" style="--h:3">${cell('13-18')}<b>×4</b><small>1 sur 6</small></div>
        <div class="rv-step" style="--h:4">${cell('17', 'black')}<b class="cs">CUL SEC 🥃</b><small>1 sur 37 + immunité 👑</small></div></div>`,
    },
    {
      icon: '🔒',
      title: 'Attention au zéro',
      short: 'Si le 0 sort, tes chances simples (rouge, pair…) vont en prison : rejouées au tour suivant, gagné = remboursé, perdu = tu bois 1 gorgée (peu importe la mise).',
      visual: `<div class="rv">${col(`<div class="rv-ball green">0</div>`, '<div class="rv-cap">Le zéro sort…</div>')}${arrow()}
        ${col(cell('ROUGE', 'red', chip('🔒', '#555')), '<div class="rv-cap">ta mise part en prison</div>')}${arrow('tour suivant')}
        ${col(win('Rouge : libéré,<br>rien à boire'), lose('Sinon :<br>tu bois 1 🍺 (peu importe la mise)'))}</div>`,
    },
  ],
  slots: [
    {
      icon: '🕹️',
      title: 'Chacun son tour au levier',
      short: 'Quand c’est ton tour, tire le levier sur ton téléphone (glisse vers le bas).',
      visual: `<div class="rv">${phone(`<div class="rv-lever"><div class="knob"></div><div class="stick"></div></div><div class="rv-cap">⬇ glisse !</div>`)}${arrow()}${col(big('🎰'), '<div class="rv-cap">Les rouleaux tournent<br>sur la télé</div>')}</div>`,
    },
    {
      icon: '💰',
      title: 'Remplis ta cagnotte',
      short: '🍒🍒🍒 +1 · 🍋🍋🍋 +2 · 🔔🔔🔔 +3 · 💎💎💎 +5 · paire +1 · 777 = JACKPOT (vole ½ cagnotte du leader). 🍺🍺 (2 ou 3 bières) = tu bois 1 tout de suite · 💀💀💀 = CUL SEC.',
      visual: `<div class="rv rv-pay">
        <div class="rv-reels">🍒🍒🍒</div><b class="g">+1</b><div class="rv-reels">🔔🔔🔔</div><b class="g">+3</b>
        <div class="rv-reels">💎💎💎</div><b class="g">+5</b><div class="rv-reels seven">777</div><b class="g">JACKPOT</b>
        <div class="rv-reels">🍺🍺 ✗</div><b class="r">bois 1</b><div class="rv-reels">💀💀💀</div><b class="r">CUL SEC</b></div>`,
    },
    {
      icon: '👍',
      title: 'Les autres parient',
      short: 'Pendant le tour d’un joueur, les autres votent 👍 gagné / 👎 perdu : le levier reste bloqué tant que tout le monde n’a pas voté. Pour l’honneur : rien à boire si tu te trompes. 🔮 3 bons pronos d’affilée = 1 gorgée à distribuer.',
      visual: `<div class="rv">${phone('<div class="rv-vote"><span class="up">👍</span><span class="down">👎</span></div>')}${arrow()}${col(win('3 bons d’affilée :<br>+1 à distribuer'), lose('Mauvais pari :<br>rien à boire'))}</div>`,
    },
    {
      icon: '🎲',
      title: 'Quitte ou double, puis distribution',
      short: 'Après un gain, tu peux tenter quitte ou double (pile ×2, face 💀 = perdu). À la fin, chacun distribue sa cagnotte EN SECRET.',
      visual: `<div class="rv">${col(`<div class="rv-coin">×2</div>`, '<div class="rv-cap">pile : cagnotte ×2</div>')}${col(`<div class="rv-coin dark">💀</div>`, '<div class="rv-cap">face : tout est perdu</div>')}${arrow('à la fin')}${col(big('🤫'), '<div class="rv-cap">distribution secrète<br>de ta cagnotte</div>')}</div>`,
    },
  ],
  bouchon: [
    {
      icon: '💰',
      title: 'Mise 1 ou 2 gorgées',
      short: `Choisis ta mise (1 à ${LIMITS.bouchonBet} gorgées) et valide.`,
      visual: `<div class="rv">${phone(`<div class="rv-amounts">${chip(1, '#555')}${chip(2)}</div><div class="rv-btn">Valider ✔</div>`)}${arrow()}${col(big('🍾'), '<div class="rv-cap">Une bouteille<br>bien secouée…</div>')}</div>`,
    },
    {
      icon: '👆',
      title: 'Garde le pouce appuyé',
      short: 'Pose ton pouce sur l’écran et ne lâche pas : le multiplicateur monte ×1.00 → ×2 → ×5…',
      visual: `<div class="rv">${phone('<div class="rv-thumb">👆</div><div class="rv-cap">appuie et tiens</div>')}${arrow()}${col('<div class="rv-mult">×1.00 <span>→</span> ×2.40 <span>→</span> ×4.10</div>', '<div class="rv-cap">la bouteille tremble de plus en plus</div>')}</div>`,
    },
    {
      icon: '💥',
      title: 'Lâche avant que ça saute !',
      short: 'Tu lâches à temps : tu DISTRIBUES mise × multiplicateur. Le bouchon saute avant : tu bois 1 gorgée (peu importe la mise).',
      visual: `<div class="rv">${col('<div class="rv-mult small">Lâché à ×2.5</div>', win('mise 2 × 2.5 :<br>tu DONNES 5 🍺'))}${col(big('💥'), '<div class="rv-cap">POP !</div>')}${col('<div class="rv-mult small">Encore appuyé…</div>', lose('trop tard :<br>tu bois 1 🍺 (peu importe la mise)'))}</div>`,
    },
    {
      icon: '😎',
      title: 'Le trompe-la-mort',
      short: `Le dernier à lâcher (sans exploser) gagne +${LIMITS.daredevilBonus} gorgée à distribuer.`,
      visual: `<div class="rv">${col(big('😎'), win(`Dernier à lâcher :<br>+${LIMITS.daredevilBonus} bonus`))}</div>`,
    },
  ],
  course: [
    {
      icon: '🏇',
      title: 'Choisis ton cheval',
      short: `Parie 1 à ${LIMITS.courseBet} gorgées sur un des 6 chevaux.`,
      visual: `<div class="rv">${phone(`<div class="rv-horses"><span>1 Mojito ×1</span><span class="on">4 Petit Jaune ×3</span><span>6 Rosé ×4</span></div>${`<div class="rv-amounts">${chip(1, '#555')}${chip(2)}${chip(3, '#555')}</div>`}`)}${arrow()}${col(big('🏁'), '<div class="rv-cap">La course part quand<br>tout le monde a parié</div>')}</div>`,
    },
    {
      icon: '📊',
      title: 'Regarde la cote',
      short: 'Favori = gain ×1, outsiders = ×2, ×3, ×4… et le gros outsider paie un CUL SEC 🥃.',
      visual: `<div class="rv rv-ladder">
        <div class="rv-step" style="--h:1"><b>×1</b><small>favori</small></div>
        <div class="rv-step" style="--h:2"><b>×2</b><small>bonne chance</small></div>
        <div class="rv-step" style="--h:3"><b>×4</b><small>outsider</small></div>
        <div class="rv-step" style="--h:4"><b class="cs">CUL SEC 🥃</b><small>le tocard</small></div></div>`,
    },
    {
      icon: '🥇',
      title: 'Ton cheval gagne ?',
      short: 'Ton cheval gagne : tu DISTRIBUES mise × cote. Il perd : tu bois 1 gorgée (peu importe la mise).',
      visual: `<div class="rv">${col('<div class="rv-cap">2 gorgées sur un cheval ×3</div>', big('🐎'))}${arrow()}${col(win('1er :<br>tu DONNES 6 🍺'), lose('perdu :<br>tu bois 1 🍺 (peu importe la mise)'))}</div>`,
    },
  ],
  blackjack: [
    {
      icon: '💰',
      title: 'Mise 1 à 3 gorgées',
      short: `Choisis ta mise (1 à ${LIMITS.blackjackBet} gorgées) et valide. Tout le monde reçoit 2 cartes, la banque en garde une cachée.`,
      visual: `<div class="rv">${phone(`<div class="rv-amounts">${chip(1, '#555')}${chip(2)}${chip(3, '#555')}</div><div class="rv-btn">Valider ✔</div>`)}${arrow()}${col(`<div class="rv-hand">${card('K', '♠')}${card('7', '♥')}</div>`, '<div class="rv-cap">toi : 17</div>')}${col(`<div class="rv-hand">${card('9', '♣')}${card('?', '')}</div>`, '<div class="rv-cap">la banque</div>')}</div>`,
    },
    {
      icon: '🃏',
      title: 'Carte ou Stop ?',
      short: 'Chacun son tour sur ton tél : CARTE pour piocher, STOP pour garder ta main. Au-dessus de 21, tu sautes : tu bois 1 gorgée (peu importe la mise).',
      visual: `<div class="rv">${phone('<div class="rv-bjbtns"><span class="hit">CARTE</span><span class="stand">STOP</span></div>')}${arrow()}${col(`<div class="rv-hand">${card('10', '♠')}${card('6', '♥')}${card('4', '♦')}</div>`, win('20 : bien joué'))}${col(`<div class="rv-hand">${card('K', '♣')}${card('5', '♦')}${card('9', '♠')}</div>`, lose('24 : sauté,<br>tu bois 1 🍺 (peu importe la mise)'))}</div>`,
    },
    {
      icon: '🏦',
      title: 'La banque joue en dernier',
      short: 'Elle retourne sa carte et tire jusqu’à 17. Plus proche de 21 qu’elle (ou si elle saute) : tu DISTRIBUES ta mise. Égalité : rien. Battu par la banque : mise perdue, rien à boire.',
      visual: `<div class="rv">${col(`<div class="rv-hand">${card('9', '♣')}${card('8', '♥')}</div>`, '<div class="rv-cap">banque : 17</div>')}${arrow()}${col('<div class="rv-cap">toi 19</div>', win('tu DONNES<br>ta mise'))}${col('<div class="rv-cap">toi 17</div>', '<div class="rv-tag">égalité :<br>rien</div>')}${col('<div class="rv-cap">toi 15</div>', lose('mise perdue, rien à boire'))}</div>`,
    },
    {
      icon: '⭐',
      title: 'Black Jack = mise ×2',
      short: 'As + 10 ou figure dès les 2 premières cartes : BLACK JACK, tu distribues ta mise ×2. Bonus : avec 2 cartes tu peux DOUBLER ta mise et recevoir une seule carte.',
      visual: `<div class="rv">${col(`<div class="rv-hand">${card('A', '♠')}${card('K', '♥')}</div>`, win('BLACK JACK :<br>tu DONNES mise ×2'))}${col(`<div class="rv-hand">${card('6', '♦')}${card('5', '♣')}</div>`, '<div class="rv-tag">11 : DOUBLER ?<br>mise ×2, 1 carte</div>')}</div>`,
    },
  ],
  sicbo: [
    {
      icon: '💰',
      title: 'Mise sur le tapis',
      short: `Pose tes jetons sur ton tél : 1 jeton = 1 gorgée (${LIMITS.sicboBet} max par case, ${LIMITS.sicboTotal} par lancer). Tout le monde mise en même temps.`,
      visual: `<div class="rv">${phone(`<div class="rv-grid">${cell('PETIT', '', chip(1))}${cell('GRAND')}${cell('TOTAL 10', 'black', chip(2))}${cell('TRIPLE', 'red')}</div><div class="rv-btn">Valider ✔</div>`)}
        ${arrow('1 jeton = 1 gorgée')}${col(`<div class="rv-cup">🎲</div>`, '<div class="rv-cap">3 dés dans le gobelet</div>')}</div>`,
    },
    {
      icon: '🥤',
      title: 'Le gobelet secoue… et jette',
      short: 'Le croupier met les 3 dés dans le gobelet, secoue et les jette sur la table. La somme des 3 dés décide.',
      visual: `<div class="rv">${col(`<div class="rv-cup shake">🎲🎲🎲</div>`, '<div class="rv-cap">ça secoue…</div>')}${arrow()}${col(diceHtml([2, 4, 5], 70, 10), '<div class="rv-cap">2 + 4 + 5 = <b style="color:var(--gold)">11</b></div>')}</div>`,
    },
    {
      icon: '📈',
      title: 'Plus c’est rare, plus ça paie',
      short: 'Petit (4-10), Grand (11-17), Pair, Impair : ×1 (perdu sur un triple) · Chiffre : ×1 par dé · Double : ×4 · Total exact : ×2 à ×5 · 4, 17 ou un TRIPLE : CUL SEC 🥃',
      visual: `<div class="rv rv-ladder">
        <div class="rv-step" style="--h:1"><b>×1</b><small>Petit · Grand<br>Pair · Impair</small></div>
        <div class="rv-step" style="--h:2"><b>×1/dé</b><small>Chiffre ${dieHtml(5, 26)}<br>(jusqu’à ×3)</small></div>
        <div class="rv-step" style="--h:3"><b>×2 à ×5</b><small>Total exact<br>Double ${diceHtml([6, 6], 22, 3)} ×4</small></div>
        <div class="rv-step" style="--h:4"><b class="cs">CUL SEC 🥃</b><small>Triple ${diceHtml([3, 3, 3], 20, 3)}<br>ou total 4 / 17</small></div></div>`,
    },
    {
      icon: '🎯',
      title: 'Gagné ou bu',
      short: 'Ton pari sort : tu DISTRIBUES la MOITIÉ de ta mise × le gain (arrondie au-dessus). Sinon : mise perdue, rien à boire.',
      visual: `<div class="rv">${col(cell('GRAND', '', chip(2)), '<div class="rv-cap">2 gorgées sur Grand</div>')}${arrow()}
        ${col(diceHtml([6, 3, 5], 46, 6), win('14 : 2 × 1 = 2,<br>tu DONNES 1 🍺'))}
        ${col(diceHtml([1, 2, 4], 46, 6), lose('7 : mise perdue,<br>rien à boire'))}</div>`,
    },
  ],
  pachinko: [
    {
      icon: '🔮',
      title: 'Chacun son tour, 10 billes',
      short: 'Quand c’est ton tour, touche la molette de puissance sur ton tél : une bille part toutes les 1,5 s, les 10 y passent.',
      visual: `<div class="rv">${phone('<div class="rv-slider"><span></span></div><div class="rv-cap" style="font-size:13px">molette de puissance</div>')}${arrow('1 bille / 1,5 s')}${col('<div class="rv-pachi"><i></i><i></i><i></i><b></b></div>', '<div class="rv-cap">le plateau à clous</div>')}</div>`,
    },
    {
      icon: '🎚️',
      title: 'Ajuste sans arrêt',
      short: 'La puissance ondule et tremble toute seule autour de ta molette : trop faible la bille retombe, trop forte elle file à gauche. Corrige en continu !',
      visual: `<div class="rv">${col('<div class="rv-slider big"><span class="wob"></span></div>', '<div class="rv-cap">ça bouge tout seul…</div>')}${arrow()}${col(lose('trop faible :<br>retombe, 0 pt'), '<div class="rv-tag">bien dosé :<br>vers les tulipes</div>')}</div>`,
    },
    {
      icon: '🌷',
      title: 'Vise les tulipes',
      short: 'Tulipe du centre = JACKPOT 15 pts · petites tulipes = 6 pts · cases du bas : 1, 3 ou 5 pts (les trous noirs : 0).',
      visual: `<div class="rv rv-pay"><span class="rv-tulip big">🌷</span><b class="g">15 pts</b><span class="rv-tulip">🌷</span><b class="g">6 pts</b>
        <span class="rv-slots"><i>1</i><i>3</i><i class="x">0</i><i>5</i><i class="x">0</i><i>3</i><i>1</i></span><b>cases du bas</b></div>`,
    },
    {
      icon: '🏆',
      title: 'Le meilleur distribue',
      short: 'Après le tour de tout le monde : le meilleur score DISTRIBUE 3 gorgées. Les autres : rien.',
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
      short: 'Il pose ses jetons sur le comptoir et réclame un montant, par exemple 37 €.',
      visual: `<div class="rv">${col('<div class="rv-big">🤵</div>', '<div class="rv-cap">« Ça fera 37 € ! »</div>')}${arrow()}${col(`<div class="rv-mult">37 €</div>`)}</div>`,
    },
    {
      icon: '👆',
      title: 'Fais glisser les liasses vers le haut',
      short: 'En bas de ton tél : des liasses de 1, 2, 5, 10, 20 et 50 €. Glisse-les vers le comptoir en haut jusqu’à la somme exacte. Trop ? Touche un billet posé pour le reprendre.',
      visual: `<div class="rv">${phone(`<div class="rv-cap" style="font-size:12px">comptoir</div><div style="display:flex;gap:3px;flex-wrap:wrap;justify-content:center">${billHtml(20, 44)}${billHtml(10, 44)}${billHtml(5, 44)}${billHtml(2, 44)}</div><div class="rv-cap" style="font-size:20px;color:var(--gold)">37 €</div><div style="display:flex;gap:4px">${bundleHtml(50, 40)}${bundleHtml(10, 40)}${bundleHtml(1, 40)}</div>`)}${arrow('glisse vers le haut')}${col('<div class="rv-big">💵</div>')}</div>`,
    },
    {
      icon: '⚡',
      title: 'Le plus rapide gagne',
      short: `Le premier à poser la somme exacte DISTRIBUE ${QUICK_PRIZE} gorgée. Les autres : rien du tout.`,
      visual: `<div class="rv">${col('<div class="rv-cap">1er · 2,4 s</div>', win(`tu DONNES ${QUICK_PRIZE} 🍺`))}${col('<div class="rv-cap">les autres</div>', '<div class="rv-tag">rien</div>')}</div>`,
    },
  ],
  bar: [
    {
      icon: '🧑',
      title: 'Un client commande un cocktail',
      short: 'Tu es le barman. Le client montre son cocktail : des couches de couleur empilées, à servir du BAS vers le HAUT.',
      visual: `<div class="rv">${col('<div class="rv-big">🧑</div>', '<div class="rv-cap">« Comme ça, s’il vous plaît ! »</div>')}${arrow()}${col(glassHtml(['jus', 'rhum', 'curacao'], 3, 70), '<div class="rv-cap">orange → jaune → bleu</div>')}</div>`,
    },
    {
      icon: '🍾',
      title: 'Verse les bouteilles dans l’ordre',
      short: `Sur ton tél, touche les bouteilles : ${BOTTLES.map((b) => b.name).join(', ')}. Une mauvaise couche gâche le verre : on recommence à zéro !`,
      visual: `<div class="rv">${phone(`${glassHtml(['jus', 'rhum'], 3, 46, ['jus', 'rhum', 'curacao'])}<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:4px">${BOTTLES.map((b) => `<span style="width:30px;height:30px;border-radius:8px;background:${b.color};border:2px solid #fff3"></span>`).join('')}</div>`)}${arrow('bon ordre')}${col(lose('mauvaise couche :<br>verre à refaire'))}</div>`,
    },
    {
      icon: '⚡',
      title: 'Le premier servi gagne',
      short: `Le premier cocktail parfait DISTRIBUE ${QUICK_PRIZE} gorgée. Les autres : rien. Les cocktails s’allongent au fil des manches.`,
      visual: `<div class="rv">${col(glassHtml(['coca', 'vodka', 'whisky', 'rhum'], 4, 60), win(`1er : tu DONNES ${QUICK_PRIZE} 🍺`))}${col('<div class="rv-cap">les autres</div>', '<div class="rv-tag">rien</div>')}</div>`,
    },
  ],
};

export const rulesFor = (g: GameId) => RULES[g];
