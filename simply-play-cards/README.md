# Simply Play Cards — coinche entre amis, en ligne ou sans Internet

Deux versions du même jeu, avec les mêmes écrans :

| Dossier | Version | Pour quoi |
|---|---|---|
| [`web/`](web/) | **100 % web** (HTML / JS / PHP / MySQL) | Le site sur ton hébergement (IONOS) : chacun joue sur son téléphone, n'importe où. Installation : [`web/LISEZMOI-IONOS.md`](web/LISEZMOI-IONOS.md). |
| [`android/`](android/) | **Appli Android sans Internet** (APK) | Pour jouer en avion, en vacances, à la cave : un téléphone sert la partie sur son Wi-Fi local, les autres le rejoignent. |

L'APK prête à installer se trouve dans les **Releases** du dépôt (`spc-apk-v…`). Elle est recompilée automatiquement par GitHub Actions
(`.github/workflows/simply-play-cards-apk.yml`) à chaque changement dans `simply-play-cards/`.

## Les deux vues de l'appli (ouvertes en même temps)

- **En ligne** : le site (`https://simply-play-cards.letusgeek.com`, réglé dans `android/app/build.gradle`), toujours à jour.
- **Sans Internet** et **Wi-Fi** : le jeu servi par le téléphone lui-même, sur son Wi-Fi local, avec le nombre d'appareils connectés.

Les deux vues restent chargées : les onglets du bas passent de l'une à l'autre instantanément. « En cours » rouvre la dernière partie, où qu'elle soit. Sans Internet au démarrage, l'appli s'ouvre sur les parties sans Internet.

## Jouer sans Internet

1. **Le téléphone hôte (Android)** installe l'APK et passe en mode sans Internet.
2. Il touche **« Créer le Wi-Fi local »** : un QR code du Wi-Fi s'affiche (nom et mot de passe). Si le téléphone refuse,
   « Point d'accès du téléphone… » ouvre le partage de connexion habituel, qui marche aussi.
3. Les autres joueurs **scannent le QR du Wi-Fi**, puis le **QR d'invitation** de la partie (icône en haut à droite d'une partie).
   Ils jouent dans leur navigateur : **rien à installer, iPhone compris**.
4. On joue comme sur le site : IA, annulation, discussion, revanche… Le téléphone hôte garde le serveur allumé même écran éteint
   (notification « Ce téléphone sert la partie », bouton « Arrêter »).

## Passer une partie d'un mode à l'autre

- **Du site vers le téléphone** (avant de prendre l'avion) : dans l'appli, « … » de la partie › **« Passer la partie sans Internet »** (une pop-up montre l'avancement). La partie continue sur le téléphone ; les autres joueurs voient un message et, sur le Wi-Fi du téléphone, scannent leur QR code (Joueurs › « Liens des joueurs (Wi-Fi) »).
- **Du téléphone vers le site** : « … » de la partie › **« Passer la partie en ligne »**, à tout moment, même sans réseau : la demande attend.
- Dès qu'Internet est disponible, l'appli envoie la partie (joueurs, scores, manche en cours, discussion) au site.
  La partie locale s'arrête et **chaque joueur reçoit son lien personnel** (QR code, copier, envoyer) pour continuer en ligne,
  chacun chez soi. Les invités encore connectés au Wi-Fi local voient directement leur lien.
- Les liens restent disponibles dans l'appli (accueil › « … » de la partie › « Liens des joueurs »).

## Comment c'est fait

- Les écrans de l'appli sont **exactement ceux de `web/`**, copiés dans l'APK à la compilation.
- `android/app/src/main/java/fr/simplyplaycards/server/` : petit serveur HTTP en Java qui reprend **la même API que `web/api/index.php`**
  (parties en mémoire, sauvegardées dans un fichier du téléphone ; attente longue avec réveil immédiat).
  Les routes `/api/v1/_local/…` (réservées au téléphone hôte) gèrent le Wi-Fi local, la file des transferts et les liens des joueurs.
- Audio/vidéo : WebRTC en connexion directe (pas de serveur relais). Sur le Wi-Fi local, les navigateurs des invités n'ont pas le droit d'utiliser le micro (page non sécurisée) : ils entendent et voient seulement le téléphone hôte.
- `android/app/src/main/java/fr/simplyplaycards/app/` : l'appli (navigateur intégré, service au premier plan, Wi-Fi local
  `LocalOnlyHotspot`, partage, impression, enregistrement d'images). Aucune bibliothèque externe.
- Essai sur ordinateur, sans Android :
  ```bash
  cd simply-play-cards/android
  javac -d /tmp/spc app/src/main/java/fr/simplyplaycards/server/*.java devserver/DevMain.java
  java -cp /tmp/spc DevMain ../web 8098 /tmp/parties.json https://mon-site   # http://127.0.0.1:8098
  touch /tmp/parties.json.internet                            # simule le retour d'Internet
  ```

## Compiler l'APK soi-même

Android Studio (ouvrir `simply-play-cards/android`) ou, avec le SDK Android et Gradle 8.7 : `gradle assembleRelease`.

La clé de signature `android/app/spc-test.jks` est une **clé d'essai publique** : elle permet d'installer chaque nouvelle version
par-dessus la précédente. Avant une publication sur le Play Store, créer une clé privée et la donner au workflow par les secrets
`SPC_KEYSTORE_BASE64`, `SPC_KEYSTORE_PASSWORD`, `SPC_KEY_ALIAS`, `SPC_KEY_PASSWORD` (Settings › Secrets and variables › Actions).
