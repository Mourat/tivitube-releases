<p align="center"><img src="_icons/icon.svg" width="112" alt=""></p>
<h1 align="center">TiviTube</h1>
<p align="center">YouTube and music on your TV: without advertising, made for the remote.<br>Android TV and Google TV.</p>

<p align="center"><b><a href="https://github.com/Mourat/tivitube-releases/releases/latest">Download the latest version</a></b></p>

<div align="center">

**English** · [Русский](README.ru.md) · [Français](README.fr.md)

</div>

<p align="center"><img src="docs/images/home.jpg" width="100%" alt="Home"></p>

## What it can do

### Watching

- Home, Shorts, subscriptions, library, channels and playlists. Every button is within reach of the remote.
- Search by voice or with the keyboard on the screen.
- Quality up to 4K. A red mark on the settings button shows what is on the screen right now.
- SponsorBlock skips the sponsor parts inside videos. Other viewers have marked them.
- A long press on a video prepares it in the background. It then starts at once.
- Shorts over the full height, with a light beside the video in its colours.

### Music

- A section of its own: songs, albums, artists, mixes and playlists. No subscription is needed.
- The player has the cover, all the buttons and the queue on one screen.
- Switch from the cover to the whole music video with one button.

### Voice-over

- Yandex voice-over: a video in another language gets a voice in Russian, English or Kazakh. You choose both languages in the menu of the voice-over. Live voices exist only in Russian. The volume of the voice and of the original can be set separately.
- If there is no translation yet, the program orders one. Signed in to Yandex, you can also get the live voices.

### Your account

- Sign in with a code: your recommendations, subscriptions, history and playlists. The program does not see your password.
- Like, subscribe and save to playlists with the remote.

## Screenshots

<p align="center">
  <img src="docs/images/video.jpg" width="49%" alt="A video with the controls">
  <img src="docs/images/shorts.jpg" width="49%" alt="Shorts">
</p>
<p align="center">
  <img src="docs/images/music.jpg" width="49%" alt="Music">
  <img src="docs/images/song.jpg" width="49%" alt="The song player">
</p>
<p align="center"><img src="docs/images/clip.jpg" width="70%" alt="The music video of a song"></p>

<sub>The videos, channels and songs in the pictures are made up. Photos: [Unsplash](https://unsplash.com), through [Lorem Picsum](https://picsum.photos).</sub>

## Installation

You need Android TV or Google TV with Android 8 or newer.

1. Download `TiviTube-*.apk` from the [latest release](https://github.com/Mourat/tivitube-releases/releases/latest).
2. Copy it to the TV with a USB stick or a file sending app.
3. Open it in a file manager on the TV and allow the installation from this source.

## Updates

The app looks for a new version by itself and offers to install it.

## One family, three screens

The three programs share the same core and look alike, so you know your way around at once.

| Program | For |
|---|---|
| [**DeskTube**](https://github.com/Mourat/desktube-releases/blob/main/README.md) | Computer: Windows, Linux, macOS |
| [**FonTube**](https://github.com/Mourat/fontube-releases/blob/main/README.md) | Android phone |
| **TiviTube** (you are here) | TV and set-top box with Android TV or Google TV |

## Build from source

You need Node.js, pnpm and the Android SDK. The TV screens are in `src/tv/`, the Android app is in `android/`, the code that talks to YouTube comes from FonTube.

```bash
pnpm install
pnpm run pack:android
cd android
./gradlew :app:assembleDebug
```

## Licence

TiviTube is based on [FreeTube](https://github.com/FreeTubeApp/FreeTube) and is distributed under the [AGPL-3.0](LICENSE) licence. The source code is in this repository. The program is not connected with YouTube, Google or Yandex.
