<p align="center"><img src="_icons/icon.svg" width="112" alt=""></p>
<h1 align="center">TiviTube</h1>
<p align="center">YouTube и музыка на телевизоре: без рекламы, с управлением пультом.<br>Android TV и Google TV.</p>

<p align="center"><b><a href="https://github.com/Mourat/tivitube-releases/releases/latest">Скачать последнюю версию</a></b></p>

<div align="center">

[English](README.md) · **Русский** · [Français](README.fr.md)

</div>

<p align="center"><img src="docs/images/home.jpg" width="100%" alt="Главная"></p>

## Что умеет

### Просмотр

- Главная, Shorts, подписки, библиотека, каналы и плейлисты. До каждой кнопки легко дойти пультом.
- Поиск голосом или с экранной клавиатуры.
- Качество до 4К. Красная метка на кнопке настроек показывает, что идёт на экране прямо сейчас.
- SponsorBlock пропускает рекламу внутри самих роликов. Эти места отмечают другие зрители.
- Долгое нажатие на видео готовит его в фоне. Потом оно запускается сразу.
- Shorts на всю высоту, по бокам подсветка в цветах видео.

### Музыка

- Отдельный раздел: песни, альбомы, исполнители, миксы и плейлисты. Подписка не нужна.
- В проигрывателе обложка, все кнопки и очередь на одном экране.
- Одна кнопка меняет обложку на полный клип.

### Озвучка

- Озвучка Яндекса: видео на другом языке получает голос на русском, английском или казахском. Оба языка выбираются в меню озвучки. Живые голоса есть только на русском. Громкость голоса и оригинала настраивается отдельно.
- Если перевода ещё нет, программа его закажет. После входа в Яндекс доступны и живые голоса.

### Ваш аккаунт

- Вход по коду: ваши рекомендации, подписки, история и плейлисты. Пароль программа не видит.
- Лайки, подписки и сохранение в плейлисты с пульта.

## Как это выглядит

<p align="center">
  <img src="docs/images/video.jpg" width="49%" alt="Видео с кнопками управления">
  <img src="docs/images/shorts.jpg" width="49%" alt="Shorts">
</p>
<p align="center">
  <img src="docs/images/music.jpg" width="49%" alt="Музыка">
  <img src="docs/images/song.jpg" width="49%" alt="Проигрыватель песни">
</p>
<p align="center"><img src="docs/images/clip.jpg" width="70%" alt="Клип песни"></p>

<sub>Видео, каналы и песни на снимках выдуманные. Фотографии: [Unsplash](https://unsplash.com), получены через [Lorem Picsum](https://picsum.photos).</sub>

## Установка

Нужен Android TV или Google TV с Android 8 или новее.

1. Скачайте `TiviTube-*.apk` со страницы [последнего выпуска](https://github.com/Mourat/tivitube-releases/releases/latest).
2. Перенесите его на телевизор флешкой или приложением для передачи файлов.
3. Откройте его в файловом менеджере телевизора и разрешите установку из этого источника.

## Обновления

Приложение само ищет новую версию и предлагает её установить.

## Одна семья, три экрана

У трёх программ общая основа и похожий вид, поэтому привыкать к каждой заново не нужно.

| Программа | Для чего |
|---|---|
| [**DeskTube**](https://github.com/Mourat/desktube-releases/blob/main/README.ru.md) | Компьютер: Windows, Linux, macOS |
| [**FonTube**](https://github.com/Mourat/fontube-releases/blob/main/README.ru.md) | Телефон с Android |
| **TiviTube** (вы здесь) | Телевизор и приставка с Android TV или Google TV |

## Сборка из исходного кода

Нужны Node.js, pnpm и Android SDK. Экраны для телевизора лежат в `src/tv/`, приложение для Android в `android/`, код для работы с YouTube взят из FonTube.

```bash
pnpm install
pnpm run pack:android
cd android
./gradlew :app:assembleDebug
```

## Лицензия

TiviTube сделан на основе [FreeTube](https://github.com/FreeTubeApp/FreeTube) и распространяется по лицензии [AGPL-3.0](LICENSE). Исходный код лежит в этом репозитории. Программа не связана с YouTube, Google и Яндексом.
