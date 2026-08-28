# Yandex Messenger Desktop

Неофициальное десктопное приложение для запуска [Яндекс Мессенджера](https://messenger.360.yandex.ru/) на Linux. Открывает веб-версию сервиса в отдельном окне, как обычный браузер, но без лишних вкладок.

> Это не продукт Яндекса. Авторизация и данные обрабатываются на стороне Яндекса — так же, как в браузере.

## Требования

### Запуск из исходников

- [Node.js](https://nodejs.org/) 18 или новее
- npm 9+

### Сборка установщика (Linux)

- Те же зависимости, что и для запуска из исходников
- Для `.deb`-пакета на некоторых системах может понадобиться `rpm` / `fpm` (electron-builder подскажет, если чего-то не хватает)

## Установка

### Вариант 1 — из исходников (для разработки)

```bash
git clone <url-репозитория> electron-yandex-messenger
cd electron-yandex-messenger
npm install
npm start
```

При первом запуске npm может попросить разрешить postinstall-скрипт Electron:

```bash
npm approve-scripts electron
npm install
```

### Вариант 2 — AppImage (Linux, без установки)

1. Соберите приложение или скачайте готовый `.AppImage` из релизов.
2. Сделайте файл исполняемым:

```bash
chmod +x "Yandex Messenger-1.0.0.AppImage"
```

3. Запустите:

```bash
./Yandex\ Messenger-1.0.0.AppImage
```

### Вариант 3 — deb-пакет (Ubuntu, Debian и производные)

1. Соберите пакет или скачайте `.deb` из релизов.
2. Установите:

```bash
sudo dpkg -i yandex-messenger-desktop_1.0.0_amd64.deb
```

Если появятся ошибки зависимостей:

```bash
sudo apt-get install -f
```

3. Запустите **Yandex Messenger** из меню приложений.

## Сборка установщика

```bash
npm install
npm run dist
```

Готовые файлы появятся в папке `dist/`:

| Файл | Описание |
|------|----------|
| `Yandex Messenger-1.0.0.AppImage` | Портативная версия для Linux |
| `yandex-messenger-desktop_1.0.0_amd64.deb` | Пакет для Debian/Ubuntu |
| `linux-unpacked/` | Распакованное приложение без установщика |

### Сборка только для Linux

```bash
npx electron-builder --linux
```

### Только AppImage или только deb

```bash
npx electron-builder --linux AppImage
npx electron-builder --linux deb
```

### Распакованная сборка (без установщика)

```bash
npm run pack
./dist/linux-unpacked/yandex-messenger-desktop
```

## Полезные команды

| Команда | Описание |
|---------|----------|
| `npm start` | Запуск приложения |
| `npm run dev` | Запуск с логами Chromium |
| `npm run dist` | Сборка установщиков |
| `npm run pack` | Сборка в папку без установщика |

## Логи и отладка

При проблемах (например, вылет после авторизации) логи сохраняются здесь:

```
~/.config/yandex-messenger-desktop/logs/navigation-latest.log
```

Открыть лог можно из меню приложения: **Справка → Открыть лог навигации**.

## Структура проекта

```
electron-yandex-messenger/
├── src/
│   ├── main.js      # главный процесс Electron
│   ├── preload.js   # preload-скрипт
│   └── logger.js    # логирование навигации
├── package.json
└── dist/            # собранные установщики (после npm run dist)
```

## Лицензия

MIT
