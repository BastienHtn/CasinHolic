import { LIMITS, type GameId } from '../../shared/game-data.ts';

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
      short: 'Ta case sort : tu DISTRIBUES ta mise × le gain. Sinon : tu BOIS ta mise.',
      visual: `<div class="rv">${col(cell('ROUGE', 'red', chip(2)), `<div class="rv-cap">2 gorgées sur Rouge</div>`)}${arrow()}
        ${col(`<div class="rv-ball red">14</div>`, win('Rouge sort :<br>tu DONNES 2 🍺'))}
        ${col(`<div class="rv-ball black">8</div>`, lose('Noir sort :<br>tu BOIS 2 🍺'))}</div>`,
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
      short: 'Si le 0 sort, tes chances simples (rouge, pair…) vont en prison : rejouées au tour suivant, gagné = remboursé, perdu = tu bois.',
      visual: `<div class="rv">${col(`<div class="rv-ball green">0</div>`, '<div class="rv-cap">Le zéro sort…</div>')}${arrow()}
        ${col(cell('ROUGE', 'red', chip('🔒', '#555')), '<div class="rv-cap">ta mise part en prison</div>')}${arrow('tour suivant')}
        ${col(win('Rouge : libéré,<br>rien à boire'), lose('Sinon :<br>tu bois ta mise'))}</div>`,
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
      short: '🍒🍒🍒 +1 · 🍋🍋🍋 +2 · 🔔🔔🔔 +3 · 💎💎💎 +5 · paire +1 · 777 = JACKPOT (vole ½ cagnotte du leader). 🍺 = tu bois 1 tout de suite · 💀💀💀 = tu bois ½ cagnotte.',
      visual: `<div class="rv rv-pay">
        <div class="rv-reels">🍒🍒🍒</div><b class="g">+1</b><div class="rv-reels">🔔🔔🔔</div><b class="g">+3</b>
        <div class="rv-reels">💎💎💎</div><b class="g">+5</b><div class="rv-reels seven">777</div><b class="g">JACKPOT</b>
        <div class="rv-reels">🍺 ✗ ✗</div><b class="r">bois 1</b><div class="rv-reels">💀💀💀</div><b class="r">bois ½</b></div>`,
    },
    {
      icon: '👍',
      title: 'Les autres parient',
      short: 'Pendant le tour d’un joueur, les autres votent 👍 il gagne / 👎 il perd : le levier reste bloqué tant que tout le monde n’a pas voté. Mauvais pari = 1 gorgée.',
      visual: `<div class="rv">${phone('<div class="rv-vote"><span class="up">👍</span><span class="down">👎</span></div>')}${arrow()}${col(win('Bon pari :<br>rien à boire'), lose('Mauvais pari :<br>tu bois 1 🍺'))}</div>`,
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
      short: 'Tu lâches à temps : tu DISTRIBUES mise × multiplicateur. Le bouchon saute avant : tu BOIS ta mise.',
      visual: `<div class="rv">${col('<div class="rv-mult small">Lâché à ×2.5</div>', win('mise 2 × 2.5 :<br>tu DONNES 5 🍺'))}${col(big('💥'), '<div class="rv-cap">POP !</div>')}${col('<div class="rv-mult small">Encore appuyé…</div>', lose('trop tard :<br>tu BOIS 2 🍺'))}</div>`,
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
      short: 'Il gagne : tu DISTRIBUES mise × cote. Il perd : tu BOIS ta mise.',
      visual: `<div class="rv">${col('<div class="rv-cap">2 gorgées sur un cheval ×3</div>', big('🐎'))}${arrow()}${col(win('1er :<br>tu DONNES 6 🍺'), lose('perdu :<br>tu BOIS 2 🍺'))}</div>`,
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
      short: 'Chacun son tour sur ton tél : CARTE pour piocher, STOP pour garder ta main. Au-dessus de 21, tu sautes et tu bois ta mise.',
      visual: `<div class="rv">${phone('<div class="rv-bjbtns"><span class="hit">CARTE</span><span class="stand">STOP</span></div>')}${arrow()}${col(`<div class="rv-hand">${card('10', '♠')}${card('6', '♥')}${card('4', '♦')}</div>`, win('20 : bien joué'))}${col(`<div class="rv-hand">${card('K', '♣')}${card('5', '♦')}${card('9', '♠')}</div>`, lose('24 : sauté,<br>tu BOIS ta mise'))}</div>`,
    },
    {
      icon: '🏦',
      title: 'La banque joue en dernier',
      short: 'Elle retourne sa carte et tire jusqu’à 17. Plus proche de 21 qu’elle (ou si elle saute) : tu DISTRIBUES ta mise. Égalité : rien. Sinon : tu BOIS ta mise.',
      visual: `<div class="rv">${col(`<div class="rv-hand">${card('9', '♣')}${card('8', '♥')}</div>`, '<div class="rv-cap">banque : 17</div>')}${arrow()}${col('<div class="rv-cap">toi 19</div>', win('tu DONNES<br>ta mise'))}${col('<div class="rv-cap">toi 17</div>', '<div class="rv-tag">égalité :<br>rien</div>')}${col('<div class="rv-cap">toi 15</div>', lose('tu BOIS<br>ta mise'))}</div>`,
    },
    {
      icon: '⭐',
      title: 'Black Jack = mise ×2',
      short: 'As + 10 ou figure dès les 2 premières cartes : BLACK JACK, tu distribues ta mise ×2. Bonus : avec 2 cartes tu peux DOUBLER ta mise et recevoir une seule carte.',
      visual: `<div class="rv">${col(`<div class="rv-hand">${card('A', '♠')}${card('K', '♥')}</div>`, win('BLACK JACK :<br>tu DONNES mise ×2'))}${col(`<div class="rv-hand">${card('6', '♦')}${card('5', '♣')}</div>`, '<div class="rv-tag">11 : DOUBLER ?<br>mise ×2, 1 carte</div>')}</div>`,
    },
  ],
};

export const rulesFor = (g: GameId) => RULES[g];
