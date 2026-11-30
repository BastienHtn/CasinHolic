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
| 🎡 **Roulette** | Tout le monde mise en même temps (1–2 gorgées/pari, 3 max par tour) | Chances simples ×1, douzaines/colonnes ×2, sixains ×4, **plein = cul sec + immunité 👑**. Zéro = chances simples **en prison** 🔒 |
| 🍾 **Le Bouchon** | Mise 1–2, garde le pouce sur l'écran, le multiplicateur monte | Lâcher = distribuer mise × multi. Bouchon sauté = boire sa mise. Dernier à lâcher +1 😎 |
| 🏇 **La Course** | 6 chevaux, cotes tirées à chaque course, mise 1–3 | ×1 à ×4, le gros outsider paie un **cul sec** |
| 🎰 **Machine à sous** | Chacun son tour tire le levier sur son tel, les autres parient « gagne/perd » | Cagnotte de gorgées (triples +1 à +5), quitte ou double, 777 = vol de ½ cagnotte du leader. Fin : **distribution secrète** puis révélation et sacre du Pigeon 🐦 |

Entre les tables : événements surprise (Happy Hour ×2, Tournée, Assurance 🛡️, Vengeance).
Fin de soirée : titres (Flambeur, Chanceux, Assoiffé, Pigeon, Aimant à culs secs) et classement.

Règles transverses : intensité (Apéro ×0,5 / Soirée ×1 / Fin de soirée ×2), plafond de 4 gorgées reçues par
distribution et par joueur, la maison mise 1 gorgée pour qui ne mise pas, bouton « C'est bu ✅ » sur le téléphone.

Équilibrage : les plafonds sont regroupés dans `LIMITS` (`shared/game-data.ts`). Avec la soirée par défaut
(Roulette 3 tours, Bouchon 2, Course 2, Machine à sous 4 tours) en intensité *Soirée*, le joueur qui boit le plus
tourne autour de 30 gorgées (mesuré avec `npm run bots`).

## Architecture

```
server/            Node + Socket.IO, fait autorité (tirages crypto, règles, minuteurs)
  room.ts          salon, joueurs, déroulé de la soirée, distribution, événements, stats
  games/*.ts       roulette, slots, bouchon, course (une machine à états chacun)
shared/            données communes (roue, paris, symboles, chevaux, événements)
client/host/       écran TV : PixiJS (WebGL) + GSAP + sons synthétisés WebAudio
  scenes/*.ts      une scène Pixi par jeu (scène virtuelle 1600×900 mise à l'échelle)
client/controller/ interface téléphone (DOM léger, vibrations, Wake Lock)
client/shared/logo.ts logo animé (machine à sous bière / vin / soda)
scripts/simulate.ts bots de test
```

Principe clé : le serveur tire le résultat **avant** l'animation et l'envoie à la TV seule. Les téléphones ne
le reçoivent qu'une fois l'animation terminée, pour ne pas gâcher le suspense.

Limite connue : les salons sont en mémoire. Redémarrer le serveur (y compris quand `tsx watch` recharge après une
modification du code serveur) ferme les parties en cours.
