# Cartes : salon de jeux de cartes entre amis

> **Nouveau : [Simply Play Cards](simply-play-cards/)**, la coinche entre amis en version web (PHP/MySQL) et en appli Android qui marche sans Internet (APK dans les Releases).

Belote, belote coinchée, jeu libre (dont la crapette) : en local sur un seul appareil, ou **en ligne** avec un lien personnel par joueur.
Chaque siège est **humain ou IA** (réglé par l'administrateur, modifiable en cours de partie).

## Jouer tout de suite

Page en ligne (mode local : un appareil, humains et IA) : https://nichozegeek.github.io/jeu2cartes/

## Lancer

```bash
python3 build.py            # assemble src/ + shared/ dans dist/cartes.html et docs/index.html (GitHub Pages)
node server/index.js        # http://localhost:8080  (Node 20 ou plus, aucune dépendance)
# ou avec Docker :
docker compose up -d --build
```

Sans serveur, ouvrir `dist/cartes.html` suffit pour jouer en local (un humain contre des IA, ou plusieurs humains qui se passent l'appareil).

## Jouer à la coinche à 3 avec une IA

1. Ouvrir l'adresse du serveur. Admin : Mode « Belote coinchée », « 3 humains + 1 IA », Où jouer « En ligne », « Créer le salon ».
2. Le panneau du salon affiche un lien par joueur : « Copier le lien » ou « Partager ». Chacun ouvre son lien sur son téléphone.
3. « Démarrer la partie ». Le donneur mélange, le joueur avant lui coupe, le donneur distribue.
4. Si un ami décroche : Menu, « Joueurs du salon », passer son siège en « IA » : l'IA joue sa main immédiatement.

## IA de belote

Quatre niveaux de force et cinq niveaux de prise de risque par siège.

* Niveaux 1 et 2 : heuristiques simples.
* Niveaux 3 à 5 : **simulation de Monte-Carlo avec cartes cachées tirées au sort** (24, 60 ou 150 tirages par décision). L'IA déduit les couleurs manquantes de chaque adversaire d'après les plis joués, simule la fin de la manche avec le barème réel, et choisit la carte qui maximise l'écart de points attendu. Les enchères sont choisies par simulation : la plus haute annonce dont la probabilité de réussite dépasse un seuil fixé par la prise de risque (de 78 % à 45 %). La coinche d'un adversaire est décidée de la même façon.
* Mesure (`node test/bench.js 4 2 80`) : le niveau 4 bat le niveau 2 dans 85 % des parties (68 sur 80), le niveau 3 bat le niveau 1 dans 83 % (50 sur 60), le niveau 5 bat le niveau 4 dans 56 % (45 sur 80).

## Organisation

| Dossier | Contenu |
|---|---|
| `shared/belote.js` | règles de la belote et de la coinche (fonctions pures sur un état JSON) et IA |
| `shared/salon.js` | sièges, historique d'annulation, planification des IA |
| `server/` | API `/api/v1` (création, vue par siège, actions, administration), long-polling, persistance en fichiers |
| `src/` | interface : coeur (animations, feuilles), belote, jeu libre, coquille |
| `test/` | règles, parties complètes IA contre IA, salon complet à 3 humains + 1 IA |

Le même moteur tourne dans la page (mode local) et sur le serveur (mode en ligne) : un joueur ne reçoit jamais que sa propre main.

## API

* `POST /api/v1/salons` : crée un salon (`opts`, `seats`), renvoie le code, le jeton d'administration et les jetons de siège.
* `GET /api/v1/salons/:code?t=JETON&since=REV&wait=20` : vue du siège, en attente d'un changement.
* `POST /api/v1/salons/:code/act`, `/undo`, `/admin` (réglage de siège, démarrage, nouvelle partie).

## Limites connues

* Seules la belote et la belote coinchée sont jouables en ligne. Président, poker et bataille ne sont pas encore codés ; la crapette est un jeu libre préparé, sans règles automatiques.
* Le mode libre reste local (un appareil, passage de l'appareil).
* La distribution manuelle carte par carte, les enchères à l'oral, le recomptage des plis et la correction du score à la main sont disponibles (réglages « Enchères » et « Comptage des points »).
