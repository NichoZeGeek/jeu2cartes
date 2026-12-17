# Simply Play Cards — installation sur IONOS (HTML / JS / PHP / MySQL)

Première version jouable : **belote coinchée de 1 à 4 joueurs**, chacun sur son téléphone, les places libres tenues par des IA.
Même principe que Cuenta mi ! : pas de Node.js, une API en PHP (≥ 7.4, extensions `pdo_mysql`, `mbstring` et `openssl`, présentes par défaut chez IONOS) et des données en MySQL.

## 1. Créer les deux bases MySQL (espace client IONOS › Hébergement › Bases de données)
- **Base des parties** : parties, joueurs, états de jeu, discussions.
- **Base des comptes** : identifiants, mots de passe (hachés) et coffres chiffrés des comptes. Séparée, comme dans Cuenta mi !.

Une seule base suffit pour essayer : laissez alors `acct_db_name` vide, les tables des comptes (`sa_…`) iront dans la base des parties.

## 2. Remplir `api/config.php`
- `db_host`, `db_name`, `db_user`, `db_pass` : la base des parties. L'hôte IONOS est de la forme `dbXXXXXXXX.hosting-data.io`.
- `acct_db_name` (et si besoin `acct_db_host`, `acct_db_user`, `acct_db_pass`) : la base des comptes. Les champs vides reprennent ceux de la base des parties.
- `admin_key` : une phrase secrète d'au moins 12 caractères pour ouvrir le back-office `/admin`.
- `acct_key` : facultatif. Sinon, une clé de chiffrement est créée au premier usage dans `api/acct_key.php`. **Gardez une copie de ce fichier** : sans lui, les coffres des comptes deviennent illisibles (les parties, elles, ne sont pas touchées).

## 3. Envoyer les fichiers
Envoyez **tout le contenu** du dossier (y compris les fichiers cachés `.htaccess` à la racine et dans `api/`) à la racine web d'un domaine ou sous-domaine, par SFTP.
L'application doit être à la racine (ex. `https://cartes.mondomaine.fr/`), pas dans un sous-dossier.

Activez le certificat SSL (HTTPS) : il est nécessaire pour installer l'appli sur le téléphone et pour partager le lien d'invitation.

## 4. Vérifier
1. `https://votre-domaine/api/v1/health` doit afficher `{"ok":true,…}`. Les tables (`sp_…` et `sa_…`) sont créées automatiquement au premier appel.
2. `https://votre-domaine/` : créez une partie contre 3 IA.
3. `https://votre-domaine/admin/` : entrez la clé `admin_key`.

## Fonctionnement
- **Parties** : chacun a sa liste de parties (en cours, archivées), comme les groupes de Cuenta mi !. Une partie se rejoint par QR code, lien ou code. Un ami prend la place d'une IA, même en cours de partie (il récupère ses cartes).
- **Hôte** : le téléphone d'un des joueurs « mène » la partie. Il exécute les règles et les IA, puis envoie au serveur l'état complet et une vue par place : chaque joueur ne reçoit que sa main. S'il s'absente plus de 15 secondes, un autre joueur reprend automatiquement le relais. Un joueur absent depuis plus de 45 secondes peut être remplacé par une IA par n'importe quel joueur à table ; il reprendra une place en revenant.
- **Synchronisation** : par attente longue (réglable dans /admin) pour que les coups arrivent presque instantanément. Si l'hébergement limite les connexions simultanées, mettez « Attente longue » à 0 : les téléphones interrogeront le serveur chaque seconde.
- **Comptes (facultatifs)** : ils servent à retrouver son profil (pseudo, avatar, dos de cartes, styles) et ses parties sur un autre appareil. Mot de passe oublié : la demande apparaît dans /admin, qui prépare un lien à usage unique à envoyer par e-mail (comme dans Cuenta mi !).

## Mises à jour
Renvoyez les fichiers modifiés **sauf `api/config.php` et `api/acct_key.php`**. La base est mise à jour toute seule au premier appel.

### 1.9 (17 décembre 2026)
- Sans Internet, les invités qui jouent dans leur navigateur (sans l'appli) n'ont plus que leur partie : pas de flèche vers le menu général, une seule partie à la fois (rejoindre une autre partie quitte la précédente), écran d'explication quand ils n'en ont pas.
- Ils ne peuvent pas être organisateurs ni créer de partie ni remplacer un joueur par une IA (refusé aussi par le serveur du téléphone). Si l'organisateur ne répond plus, la partie se met en pause et ils attendent son retour.
- Leurs Réglages n'ont plus Apparence ni Archivage : seulement « Quitter la partie ».
- Le site en ligne et l'appli ne changent pas.

### 1.8 (17 décembre 2026)
- Nouveau style « Ardoise de bistrot » (Profil › Apparence › Style de l'appli) : ardoise sombre, craie et or, titres DM Serif Display, texte Work Sans, notes à la main en Caveat. Les polices sont fournies dans `fonts/` (aucun appel à Google Fonts, marche aussi sans Internet).
- Coupe : on touche la tranche du paquet, la vue zoome sur l'angle, on monte ou descend le doigt pour placer la coupe (le paquet du dessus se soulève) et la coupe se fait au relâcher. Bouton « Au hasard » ; au clavier : flèches puis Entrée.

### 1.7 (16 décembre 2026)
- Un joueur qui quitte la partie (ou ne répond plus pendant environ 50 s) la met en pause pour tout le monde. L'organisateur choisit : l'attendre, ou le remplacer par une IA dont il règle le nom, le niveau et la prise de risque. « Libérer » une place passe par le même formulaire, et toute la table est prévenue par une pop-up.
- Onglet Joueurs : toucher son avatar ou son nom permet de changer son pseudo et son avatar.
- Panneau d'enchère repliable pour voir la table ; discussion du plateau ouverte sans faire monter le clavier ; messages tout prêts réordonnables.
- « Historique et corrections » retiré des Réglages (il reste dans Scores › Graphiques, bouton crayon).
- Le dernier pli consulté reste devant les cartes jouées entre-temps.
- Graphiques : évolution des scores en haut, camembert et plis cumulés par équipe en bas ; seul un graphique en plein écran peut pivoter, le reste de l'appli reste en portrait.
- Notifications « à toi de jouer » / « nouveau message » corrigées sur téléphone (via le service worker).
- Invités du Wi-Fi local : quatre onglets, et un lien vers la version sécurisée du téléphone pour utiliser micro et caméra.

### 1.6.1 (16 décembre 2026)
- Va avec l'appli Android 1.6 : les onglets « Sans Internet » et « Wi-Fi » font passer directement à la vue du téléphone, et les transferts se lancent depuis le « … » d'une partie, avec la pop-up d'avancement.
- Sur le site seul (navigateur), l'onglet Wi-Fi est masqué ; « Sans Internet » présente l'appli.
- Mise à jour : envoyer le zip par-dessus l'existant (dossier du site indiqué chez IONOS).

### 1.6 (15 décembre 2026)
- Accueil comme Cuenta mi ! : onglets En ligne · En cours · Sans Internet · Wi-Fi, et avatar + pseudo en haut à droite pour le profil et le compte. Les onglets Sans Internet et Wi-Fi sont des maquettes cliquables de l'appli Android (bandeau « disponible uniquement dans l'application »).
- Profil et compte en sous-menus : compte, pseudo et avatars (plusieurs photos gardées dans le compte), apparence (clair / sombre / automatique), dos des cartes (plusieurs images), IA, discussion et messages tout prêts, notifications, archivage, sauvegarde locale (fichier).
- Dans une partie, un 5e onglet « Réglages » : nom, règles, discussion, apparence, notifications, codes de connexion, historique et corrections des scores (organisateur), archivage et durée de vie. L'onglet Joueurs ne garde que l'invitation et la table ; chaque IA se règle séparément, même en cours de partie.
- Scores : 4 graphiques (évolution, origine des points, plis par équipe, plis par joueur), agrandissables ; correction des lignes par l'organisateur (annuler une manche, modifier, supprimer, ajouter).
- Discussion : vidéos en grand sur 4 cadrans, ta vidéo réductible, zoom sur une personne.
- Deux parties de ta liste ne portent plus le même nom (« Coinche 2 », « Coinche 3 »…).
- IA nettement plus forte (simulations plus réalistes, déductions tirées des enchères).
- Mise à jour : envoyer tout le zip par-dessus l'existant. La base n'a pas de nouvelle table.

### 1.5 (14 décembre 2026)
- Coinche à tout moment des enchères, dès qu'un adversaire tient la plus haute enchère, avec le bouton « Tu coinches ? » (poing) et l'animation du poing qui tape sur la table (aussi pour la surcoinche).
- Discussion sur le plateau : bandeau en bas du jeu, à déplier, et bulles près des joueurs ; réglable dans l'onglet Discussion.
- Audio et vidéo entre joueurs (WebRTC, connexion directe, sans serveur relais) : à activer dans l'onglet Discussion.
- Correction : les champs de texte ne s'effacent plus pendant la saisie.
- Tapis, tableau des scores et dos des cartes choisis par l'organisateur : appliqués chez tous les joueurs (chacun peut garder son propre style).
- Un nouveau joueur qui veut prendre la place d'une IA, ou le remplacement d'un joueur absent par une IA : l'organisateur reçoit une demande à accepter. Si un joueur ne répond plus depuis une minute, l'organisateur se voit proposer de le remplacer.
- Appli Android : une partie du site peut être emportée sur le téléphone (route `/export`, puis `/moved`).
- La base se met à jour toute seule (schéma 1.5) au premier appel. Envoyer tout le contenu du zip par-dessus l'existant, `.htaccess` compris (`api/config.php` n'est pas dans le zip).

### 1.4 (13 décembre 2026)
- Nouvelle route `POST /api/v1/import` : reçoit une partie jouée sans Internet avec l'appli Android (joueurs, scores, manche en cours, discussion). Chaque joueur reçoit un nouveau lien personnel pour continuer en ligne.
- Accueil, liens et partage adaptés à l'appli (mode sans Internet). Rien à changer dans `api/config.php`.
- Mise à jour : envoyer `api/index.php`, `js/` (dont le nouveau `js/offline.js`), `css/app.css` et `sw.js`, par-dessus l'existant.

### 1.3 (13 décembre 2026)
- Accueil comme Cuenta mi ! : toutes les parties sur une page, les archivées dans une section à déplier ; « … » : archiver / désarchiver, supprimer la partie (organisateur) ou la retirer de ma liste (autres joueurs).
- Nouvel onglet « Partie en cours » : retour direct à la dernière partie ouverte.
- Avatar personnalisé corrigé ; sélection du tapis visible pour les trois tapis.
- Dos des cartes, tapis et tableau des scores : valeurs par défaut dans le profil, réglables pour chaque partie (onglet Joueurs).
- Dernier pli consultable jusqu'à ce qu'un nouveau pli soit terminé.
- Fin de manche : plis de chaque équipe étalés sur le tapis (toucher un tas = tous les plis en liste) ; résultat dans le panneau du bas ; plus de bouton « Voir le tapis ».
- IA : noms par défaut Agathe, Francis et Manon, modifiables dans le profil.

### 1.2 (13 décembre 2026)
- QR code d'invitation en haut à droite de chaque partie (plein écran, imprimer l'affiche, enregistrer, partager).
- Onglet Joueurs : grand QR code, copier le code, lien d'invitation et lien de connexion (copier, partager, QR code), dos des cartes de la partie.
- Le dos des cartes est celui choisi par l'organisateur, vu par tous les joueurs.
- Annonces et scores plus lisibles, sans clignotement ; plus de bouton de tri ni de compteur de cartes.
- Jouer : faire glisser la carte au centre (ou la toucher deux fois) ; main en grand : deux doigts vers le haut.
- Dernier pli affiché au centre du tapis ; coup affiché tout de suite chez les invités ; synchronisation allégée.
- Profil : photo et image de dos toujours re-sélectionnables, aperçu des styles de scores, pseudo du compte par défaut, contrôle « Imposé » par défaut.
- Le dossier des icônes s'appelle maintenant `img/` (l'ancien dossier `icons/` peut être supprimé).

## Dépannage
- `{"error":"db_connect"}` : hôte ou identifiants de la base des parties incorrects dans `api/config.php`.
- `{"error":"acct_db"}` : base des comptes inaccessible (vérifiez `acct_db_*`).
- Erreur 404 sur `/api/...` : le `.htaccess` de `api/` n'a pas été envoyé (fichier caché), ou `mod_rewrite` est inactif.
- Erreur 401 permanente : l'en-tête Authorization est supprimé ; vérifiez que les deux `.htaccess` sont présents.

## Contenu
```
index.html, manifest.webmanifest, sw.js, .htaccess   application (PWA) ; img/ : icônes
css/app.css                                           styles (thème Cuenta mi !, clair et sombre)
js/belote.js                                          règles et IA (héritage jeu2cartes + surcoinche)
js/ai-worker.js                                       calcul des IA hors du fil principal
js/game.js                                            partie : synchro, hôte, tapis, gestes, onglets
js/main.js, store.js, util.js, editor.js, qr.js       accueil, profil, compte, éditeur d'image, QR code
api/index.php, lib.php, acct.php, config.php          API, base des parties, base des comptes, configuration
admin/index.php, admin.css, .htaccess                 back-office
```
