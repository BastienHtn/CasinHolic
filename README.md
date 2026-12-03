# 🎰 Casinholic

Party game « casino à boire » : un **écran principal** (TV, projecteur, PC) et un **téléphone par joueur**.
On mise des gorgées sur 4 jeux de casino, les gagnants distribuent, les perdants boivent.

> L'abus d'alcool est dangereux pour la santé. Le mode **Apéro** (×0,5) existe, l'eau aussi. 💧

## Lancer

```bash
npm install
npm run dev
```

- **Écran TV** : ouvre <http://localhost:5173> sur le PC branché à la télé (bouton ⛶ pour le plein écran).
- **Téléphones** : scanne le QR code affiché (même Wi‑Fi que le PC). L'adresse utilise l'IP locale du PC.
  Si plusieurs IP sont détectées, un menu permet de choisir la bonne.
- Pare-feu Windows : autorise Node.js sur les réseaux privés si les téléphones n'arrivent pas à se connecter.

### Tester seul avec des bots

```bash
npm run bots -- 3 --join ABCD   # 3 bots rejoignent le salon ABCD affiché sur la télé
npm run bots -- 4               # simule une soirée complète sans écran (test serveur)
```

### Production

```bash
npm run build   # compile le front dans dist/
npm start       # le serveur (port 3001 ou $PORT) sert le jeu + le temps réel
```

## Publier sur Render

Le dépôt contient un `render.yaml` (Blueprint) prêt à l'emploi.

1. Pousse le dépôt sur GitHub (ou GitLab).
2. Sur <https://dashboard.render.com> : **New + → Blueprint**, choisis le dépôt, valide.
   Render crée le Web Service `casinholic` (build `npm install --include=dev && npm run build`, démarrage `npm start`).
3. Ouvre l'adresse `https://casinholic-xxxx.onrender.com` sur la TV : le QR code pointe automatiquement vers cette
   adresse, les téléphones peuvent être sur n'importe quel réseau (4G comprise).

Sans Blueprint : **New + → Web Service**, mêmes commandes de build/démarrage, variable `NODE_VERSION=22`,
health check `/healthz`.

À savoir :
- **Offre gratuite** : le service s'endort après ~15 min sans trafic, le premier chargement prend alors ~1 min.
  Ouvre l'écran TV un peu avant la soirée. L'offre *Starter* supprime la mise en veille.
- **Une seule instance** : les salons sont en mémoire, ne pas activer plusieurs instances.
- Un redéploiement ou une mise en veille ferme les parties en cours.
- Le HTTPS de Render active le maintien de l'écran allumé (Wake Lock) sur les téléphones.

## Les jeux

| Table | Principe | Gains |
|---|---|---|
| 🎡 **Roulette** | Tout le monde parie en même temps : **un seul pari par tour, mise fixe de 1** (mode soft : 1–2 jetons/pari, 3 max) | Chances simples ×1, douzaines/colonnes ×2, sixains ×4, **plein = cul sec + immunité 👑**. Perdu = rien à boire. Zéro = tout perd (mode soft : chances simples **en prison** 🔒) |
| 🍾 **Le Bouchon** | Mise 1–2, garde le pouce sur l'écran, le multiplicateur monte | Lâcher = distribuer mise × multi. Bouchon sauté en appuyant encore = **boire sa mise** (pas de pouce posé au départ = 1 gorgée). Dernier à lâcher +1 😎 |
| 🏇 **La Course** | 6 chevaux, cotes tirées à chaque course, **mise fixe de 1** (mode soft : 1–3) | ×1 à ×4, le gros outsider paie un **cul sec**. Mauvais cheval = 1 gorgée. Pari de la maison (joueur qui n'a pas parié) : gratuit s'il perd |
| 🎲 **Sic Bo** | Tout le monde parie (**un seul pari par lancer, mise fixe de 1** ; mode soft : 1–2 jetons/pari, 3 max), puis 3 dés sont secoués dans le gobelet et jetés | Petit / Grand / Pair / Impair ×1 (perdus sur un triple), chiffre ×1 par dé, double ×4, total exact ×2 à ×5, **total 4 / 17 ou triple = cul sec**. Perdu = rien à boire |
| 🔮 **Pachinko** | Chacun son tour, 10 billes : dès qu'on touche la molette de puissance, une bille part toutes les 1,5 s. La puissance réelle ondule et tremble autour de la molette | Tulipe centrale 15 pts, petites tulipes 6, cases 1 / 3 / 5 (trous = 0). Le meilleur score **distribue 3** gorgées, les autres rien |
| 🎰 **Machine à sous** | Chacun son tour tire le levier sur son tel, les autres parient « gagné / perdu » : 3 bons pronos d'affilée = 1 gorgée à distribuer, se tromper ne coûte rien. On ne parie que si une série de 3 reste possible (sinon pas de vote, et le levier n'attend pas ce joueur) | Cagnotte de gorgées (triples +1 à +5), quitte ou double, 777 = vol de ½ cagnotte du leader. 🍺🍺 (2 ou 3 bières) = boire 1, 💀💀💀 = **cul sec**. Fin : **distribution secrète** puis révélation et sacre du Pigeon 🐦 |

Entre les tables : événements surprise (Happy Hour ×2, Tournée, Assurance 🛡️, Vengeance).
Fin de soirée : titres (Gros Coup, Chanceux, Assoiffé, Pigeon, Aimant à culs secs) et classement.

Mode alcool : chaque pari a un enjeu. Roulette, Sic Bo et Course se jouent avec **un seul pari de 1** (le choix porte
sur la case ou le cheval, le gain = la cote) ; perdu = rien, sauf mauvais cheval = 1 gorgée. Le Bouchon se perd
en buvant sa mise ; la machine à sous fait boire 🍺🍺 = 1 gorgée, 💀💀💀 = cul sec et le quitte ou double raté ; ses
pronos ne servent qu'à la série de 3. Le Black Jack n'a pas de mise. En mode soft, les mises restent libres et une
mise perdue coûte ses jetons.

Règles transverses : intensité (Apéro ×0,5 / Soirée ×1 / Fin de soirée ×2), plafond de 4 gorgées reçues par
distribution et par joueur, la maison parie 1 pour qui ne parie pas (sans le faire boire s'il perd), bouton « C'est bu ✅ » sur le téléphone.

Équilibrage : les plafonds sont regroupés dans `LIMITS` (`shared/game-data.ts`). Avec la soirée par défaut
(Roulette 3 tours, Bouchon 2, Course 2, Machine à sous 4 tours) en intensité *Soirée*, le joueur qui boit le plus
tourne autour de 30 gorgées (mesuré avec `npm run bots`).

## Appli Android TV

Le dossier `android-tv/` contient une petite appli Android TV qui ouvre l'écran principal
(https://casinholic.onrender.com/) en plein écran, sans navigateur : bannière dans le lanceur de la TV,
écran toujours allumé, navigation à la télécommande (flèches + OK), Retour ferme le QR code agrandi
puis double Retour pour quitter. Les joueurs rejoignent toujours avec leur téléphone via le QR code.

L'APK est compilé par GitHub Actions (`.github/workflows/android-tv.yml`) à chaque modification
de `android-tv/` et publié dans la release **android-tv** du dépôt. Pour viser une autre adresse :
onglet Actions → « APK Android TV » → *Run workflow* → champ `url`.

Installation sur la TV : activer les « sources inconnues », puis installer `casinholic-tv.apk`
(clé USB + gestionnaire de fichiers, appli « Send files to TV », ou `adb install casinholic-tv.apk`).

## Architecture

```
server/            Node + Socket.IO, fait autorité (tirages crypto, règles, minuteurs)
  room.ts          salon, joueurs, déroulé de la soirée, distribution, événements, stats
  games/*.ts       roulette, slots, bouchon, course, blackjack, sicbo, pachinko, quick (guichet + bar)
shared/            données communes (roue, paris, symboles, chevaux, événements)
client/host/       écran TV : PixiJS (WebGL) + GSAP + sons synthétisés WebAudio
  music.ts         musique d'ambiance (TV uniquement), lue en streaming depuis audio/ ; volumes musique / effets dans la barre du haut
audio/             morceaux d'ambiance (.m4a, .mp3…) : tous les fichiers du dossier forment la playlist (/api/music)
  scenes/*.ts      une scène Pixi par jeu (scène virtuelle 1600×900 mise à l'échelle) : rendu 2D
  three/*.ts       rendu 3D low-poly (Three.js) : roulette, course, bouteille, machine à sous, black jack, sic bo, pachinko
client/controller/ interface téléphone (DOM léger, vibrations, Wake Lock)
client/shared/logo.ts logo animé (machine à sous bière / vin / soda)
client/shared/rules.ts règles illustrées des mini-jeux (TV + téléphone)
shared/avatars.ts  les 10 avatars SVG + pastille ronde (photo ou personnage)
scripts/simulate.ts bots de test
```

### Le Black Jack

Pas de mise : 2 cartes chacun (la banque en cache une), puis chacun son tour sur son téléphone : **CARTE** ou
**STOP**. La banque retourne sa carte et tire jusqu'à 17. Plus proche de 21 que la banque (ou banque qui saute) =
tu distribues **1 gorgée** ; **Black Jack** (As + 10/figure d'entrée) = tu distribues **3 gorgées** ; égalité, perdu
ou sauté = rien. Les cartes décisives (21 pile ou carte de trop) passent au ralenti sur un léger roulement de tambour.
Règles dans shared/blackjack.ts (BJ_PAY, DEALER_STANDS).

### Mode soft (sans alcool)

Bouton **Classique / Soft** dans les réglages du salon. En soft, chacun démarre avec 30 jetons (`SOFT_START`) et
joue pour soi : les gains ajoutent des jetons, les mises perdues en retirent, personne ne donne rien à personne
(pas de distribution) et il n'y a pas d'événements surprise. Les « culs secs » deviennent un gain ×8 la mise
(`SOFT_CULSEC` : plein de la roulette, triple / 4 / 17 au sic bo, gros outsider de la course, qui se démarque ainsi
du ×4 suivant). La machine à sous ferme toujours la soirée : chaque cagnotte y démarre au total de jetons du joueur,
et le 777 vole la moitié de celle du 1er du classement — seule interaction entre joueurs. Fin de soirée : classement
au total de jetons et titres liés aux jeux (Gros Coup, Veinard, Flambeur, Mécène, Voleur, Roi de la Roulette, Jockey
d'Or, Seigneur des Dés…). Les textes « gorgées » des écrans sont réécrits en « jetons » par `shared/soft-text.ts`.

### Le Guichet et Le Bar (jeux de rapidité)

Le premier qui réussit gagne 1 gorgée à distribuer (1 jeton en mode soft), les autres rien
(`server/games/quick.ts`, données dans `shared/quick.ts`). Le serveur valide chaque geste et envoie la progression
de chacun en direct à la TV (message `live`).
- **Le Guichet 💵** : le croupier pousse ses jetons sur le comptoir et annonce une somme ; sur le téléphone, on fait
  glisser des liasses (1, 2, 5, 10, 20, 50 €) vers le comptoir en haut jusqu'à la somme exacte (toucher un billet posé
  le reprend).
- **Le Bar 🍹** : un client s'accoude au comptoir et commande un cocktail en couches, visible seulement sur la TV ;
  sur le téléphone on glisse les bouteilles (Curaçao, Vodka, Whisky, Rhum, Coca, Jus d'orange), mélangées à chaque
  cocktail, vers le verre, du bas vers le haut. Une mauvaise couche gâche le verre.
  3 couches au début, jusqu'à 6 au fil des manches.

### Le Sic Bo

Paris comme à la roulette (tapis sur le téléphone, onglets Petit/Grand, Chiffres, Doubles, Totaux). Sur la TV, le
croupier présente les 3 dés, les met dans le gobelet doré, ferme le couvercle, secoue, puis jette les dés sur le
tapis : ils roulent, rebondissent et s'arrêtent sur le tirage du serveur. Les cases gagnantes du tapis s'allument.
Le déroulé (`ROLL` dans shared/sicbo.ts) est commun à la 2D et à la 3D : la scène 2D calcule gobelet et dés dans un
repère « table », la 3D le relit. Gains dans `sicboPay`.

### Le Pachinko

Le serveur simule chaque bille (shared/pachinko.ts : clous, arc, tulipes, cases) et envoie sa trajectoire ; la TV la
rejoue telle quelle, en 2D comme en 3D. La molette du téléphone envoie sa position ~12 fois par seconde sans
renvoyer tout l'état (message `live` vers la TV seulement). Puissance réelle = molette + ondulation lente +
tremblement + hasard : impossible de « bloquer » la bonne puissance. Une manche = chaque joueur joue ses 10 billes ;
le meilleur score distribue 3 gorgées (ex aequo = tous les premiers).

### Avant chaque mini-jeu

La TV fait défiler les règles en images (une diapo toutes les 7 s, en boucle) et chaque téléphone affiche
un résumé avec un gros bouton **JE SUIS PRÊT**. Le jeu démarre dès que tous les joueurs connectés sont prêts,
même si l'explication n'est pas finie. L'hôte peut forcer le départ avec ⏩ ; départ automatique au bout de 2 min.

### Avatars et QR code

Chaque joueur choisit un des 10 personnages (5 en smoking, 5 en tenue de soirée, visages « statuette dorée »
neutres) ou prend une photo : le téléphone la recadre en carré 256 px, le serveur la garde en mémoire et la sert
sur /avatar/CODE/ID. Pendant toute la soirée, un QR code reste en bas de la barre latérale de la TV (touche-le
pour l'agrandir) : un joueur peut rejoindre en cours de route.

Les avatars sont rangés en catégories repliables : **Classiques** (ouverte par défaut) et **Dream Team**.
Pour la Dream Team, déposer des JPEG ronds ou carrés dans `avatars/dream-team/` (voir le LISEZMOI du dossier) ;
le nom du fichier devient le nom de l'avatar. La catégorie n'apparaît que si le dossier contient des images.

### Rendu 3D / 2D

L'écran TV démarre en **3D low-poly** (Three.js). Le bouton **3D / 2D** de la barre du haut bascule à tout
moment vers la version 2D d'origine (PixiJS), par exemple si la machine qui affiche la TV rame ; le choix est
mémorisé. On peut aussi forcer le mode dans l'adresse : `/?rendu=2d` ou `/?rendu=3d`. Sans WebGL, la 2D est
utilisée automatiquement.

Chaque scène 3D hérite de la scène 2D correspondante : toute la logique (tirages, trajectoire de la bille,
bandes des rouleaux, progression des chevaux, tremblement de la bouteille), les sons et le HUD sont partagés.
La 3D ne fait que redessiner les objets à partir de ces valeurs, donc les deux rendus restent synchronisés.

Principe clé : le serveur tire le résultat **avant** l'animation et l'envoie à la TV seule. Les téléphones ne
le reçoivent qu'une fois l'animation terminée, pour ne pas gâcher le suspense.

Limite connue : les salons sont en mémoire. Redémarrer le serveur (y compris quand `tsx watch` recharge après une
modification du code serveur) ferme les parties en cours.
