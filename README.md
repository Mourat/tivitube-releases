# TiviTube

Программа для просмотра YouTube на телевизорах и приставках с Android TV и Google TV. Управляется пультом. Есть подписки, библиотека,
Shorts, поиск, пропуск рекламы в роликах (SponsorBlock) и русская озвучка Яндекса.

Версия для телефона: [FonTube](https://github.com/Mourat/fontube-releases). Версия для компьютера: [DeskTube](https://github.com/Mourat/desktube-releases).

## Установка

Готовые файлы появятся на странице [выпусков](../../releases). Нужен Android 8 или новее.

## Сборка из исходного кода

Нужны Node.js, pnpm и Android SDK. Экраны для телевизора лежат в `src/tv/`, приложение для Android в `android/`, остальное общее с FonTube.

```bash
pnpm install
pnpm run pack:android
cd android
./gradlew :app:assembleDebug
```

## Лицензия

AGPL-3.0. Сделано на основе [FreeTube](https://github.com/FreeTubeApp/FreeTube).
