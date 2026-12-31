<p align="center"><img src="_icons/icon.svg" width="112" alt=""></p>
<h1 align="center">TiviTube</h1>
<p align="center">YouTube et la musique sur votre téléviseur : sans publicité, à la télécommande.<br>Android TV et Google TV.</p>

<p align="center"><b><a href="https://github.com/Mourat/tivitube-releases/releases/latest">Télécharger la dernière version</a></b></p>

<div align="center">

[English](README.md) · [Русский](README.ru.md) · **Français**

</div>

<p align="center"><img src="docs/images/home.jpg" width="100%" alt="Accueil"></p>

## Fonctions

### Regarder

- Accueil, Shorts, abonnements, bibliothèque, chaînes et playlists. Chaque bouton s’atteint facilement à la télécommande.
- Recherche vocale ou avec le clavier à l’écran.
- Qualité jusqu’en 4K. Une marque rouge sur le bouton des réglages indique ce qui s’affiche en ce moment.
- SponsorBlock saute les passages sponsorisés dans les vidéos. D’autres spectateurs les ont signalés.
- Un appui long sur une vidéo la prépare en arrière-plan. Elle démarre ensuite aussitôt.
- Les Shorts sur toute la hauteur, avec une lumière aux couleurs de la vidéo.

### Musique

- Une section à part : chansons, albums, artistes, mix et playlists. Aucun abonnement n’est nécessaire.
- Le lecteur réunit la pochette, tous les boutons et la file d’attente sur un seul écran.
- Un bouton remplace la pochette par le clip entier.

### Voix off

- Voix off de Yandex : une vidéo dans une autre langue reçoit une voix en russe, en anglais ou en kazakh. Vous choisissez les deux langues dans le menu de la voix off. Les voix naturelles n’existent qu’en russe. Le volume de la voix et celui de l’original se règlent séparément.
- S’il n’y a pas encore de traduction, le programme la commande. Une fois connecté à Yandex, vous avez aussi accès aux voix naturelles.

### Votre compte

- Connexion par code : vos recommandations, abonnements, historique et playlists. Le programme ne voit pas votre mot de passe.
- J’aime, abonnements et ajout aux playlists à la télécommande.

## Captures d’écran

<p align="center">
  <img src="docs/images/video.jpg" width="49%" alt="Une vidéo avec les commandes">
  <img src="docs/images/shorts.jpg" width="49%" alt="Shorts">
</p>
<p align="center">
  <img src="docs/images/music.jpg" width="49%" alt="Musique">
  <img src="docs/images/song.jpg" width="49%" alt="Le lecteur de musique">
</p>
<p align="center"><img src="docs/images/clip.jpg" width="70%" alt="Le clip d’une chanson"></p>

<sub>Les vidéos, les chaînes et les chansons des captures sont inventées. Photos : [Unsplash](https://unsplash.com), via [Lorem Picsum](https://picsum.photos).</sub>

## Installation

Il faut Android TV ou Google TV avec Android 8 ou plus récent.

1. Téléchargez `TiviTube-*.apk` depuis la [dernière version](https://github.com/Mourat/tivitube-releases/releases/latest).
2. Copiez-le sur le téléviseur avec une clé USB ou une application d’envoi de fichiers.
3. Ouvrez-le dans un gestionnaire de fichiers du téléviseur et autorisez l’installation depuis cette source.

## Mises à jour

L’application cherche elle-même une nouvelle version et propose de l’installer.

## Une famille, trois écrans

Les trois programmes ont la même base et se ressemblent : on s’y retrouve tout de suite.

| Programme | Pour |
|---|---|
| [**DeskTube**](https://github.com/Mourat/desktube-releases/blob/main/README.fr.md) | Ordinateur : Windows, Linux, macOS |
| [**FonTube**](https://github.com/Mourat/fontube-releases/blob/main/README.fr.md) | Téléphone Android |
| **TiviTube** (vous êtes ici) | Téléviseur et boîtier sous Android TV ou Google TV |

## Compiler le code source

Il faut Node.js, pnpm et le SDK Android. Les écrans du téléviseur sont dans `src/tv/`, l’application Android dans `android/`, ce qui parle à YouTube vient de FonTube.

```bash
pnpm install
pnpm run pack:android
cd android
./gradlew :app:assembleDebug
```

## Licence

TiviTube est basé sur [FreeTube](https://github.com/FreeTubeApp/FreeTube) et distribué sous licence [AGPL-3.0](LICENSE). Le code source se trouve dans ce dépôt. Le programme n’a aucun lien avec YouTube, Google ou Yandex.
