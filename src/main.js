const {
  app,
  BrowserWindow,
  Menu,
  shell,
  session,
  nativeTheme,
} = require('electron');
const path = require('path');
const { initLogger, log, logCritical, getLogFilePath, closeLogger } = require('./logger');

const MESSENGER_URL = 'https://messenger.360.yandex.ru/';
const PARTITION = 'persist:yandex-messenger';

const YANDEX_SUFFIXES = [
  'yandex.ru',
  'yandex.com',
  'yandex.net',
  'yandex.kz',
  'yandex.by',
  'yandex.uz',
  'ya.ru',
];

const AUTH_HOSTS = [
  'passport.yandex.ru',
  'oauth.yandex.ru',
  'login.yandex.ru',
  'id.yandex.ru',
  'auth.yandex.ru',
  'sso.yandex.ru',
  'sso.passport.yandex.ru',
];

let mainWindow = null;

if (process.platform === 'linux') {
  app.disableHardwareAcceleration();
  app.commandLine.appendSwitch('disable-gpu');
  app.commandLine.appendSwitch('disable-gpu-compositing');
}

function getWebPreferences() {
  return {
    partition: PARTITION,
    preload: path.join(__dirname, 'preload.js'),
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: false,
    spellcheck: true,
  };
}

function isYandexUrl(url) {
  try {
    const { protocol, hostname } = new URL(url);
    if (protocol === 'about:' || protocol === 'blob:' || protocol === 'data:') {
      return true;
    }
    if (protocol !== 'https:' && protocol !== 'http:') {
      return false;
    }
    return YANDEX_SUFFIXES.some(
      (suffix) => hostname === suffix || hostname.endsWith('.' + suffix),
    );
  } catch {
    return false;
  }
}

function isAuthUrl(url) {
  try {
    const { hostname } = new URL(url);
    return AUTH_HOSTS.some(
      (host) => hostname === host || hostname.endsWith('.' + host),
    );
  } catch {
    return false;
  }
}

function isMessengerHome(url) {
  try {
    const { hostname, pathname } = new URL(url);
    return hostname === 'messenger.360.yandex.ru' || pathname.includes('/chat');
  } catch {
    return false;
  }
}

function navigateInApp(url, reason) {
  log('navigate-in-app', reason, { url });
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.loadURL(url);
  }
}

function handleAuthPopupReturn(popupWindow, url) {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }

  log('auth-popup', 'completed, returning to messenger', { url });

  if (isMessengerHome(url)) {
    mainWindow.loadURL(url);
  } else {
    mainWindow.webContents.reload();
  }

  if (!popupWindow.isDestroyed()) {
    popupWindow.close();
  }

  mainWindow.show();
  mainWindow.focus();
}

function attachNavigationHandlers(webContents, browserWindow) {
  const isMain = () => browserWindow === mainWindow;

  webContents.setWindowOpenHandler((details) => {
    const { url, disposition, frameName } = details;
    const yandex = isYandexUrl(url);
    const auth = isAuthUrl(url);

    log('window-open', auth ? 'auth popup' : yandex ? 'in-app' : 'external', {
      url,
      disposition,
      frameName,
      isYandexUrl: yandex,
      isAuthUrl: auth,
    });

    if (!yandex) {
      shell.openExternal(url);
      return { action: 'deny' };
    }

    if (auth || disposition === 'new-window' || disposition === 'foreground-tab') {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 520,
          height: 720,
          parent: mainWindow ?? undefined,
          modal: false,
          autoHideMenuBar: true,
          title: 'Яндекс — вход',
          webPreferences: getWebPreferences(),
        },
      };
    }

    navigateInApp(url, 'window-open');
    return { action: 'deny' };
  });

  const logNavigationEvent = (eventName, event, url, extra = {}) => {
    const resolvedUrl = typeof url === 'string' ? url : event?.url;
    const yandex = isYandexUrl(resolvedUrl);

    log(eventName, yandex ? 'allow' : 'block + open external', {
      url: resolvedUrl,
      isYandexUrl: yandex,
      isMainFrame: event?.isMainFrame ?? extra.isMainFrame,
      isInPlace: event?.isInPlace ?? extra.isInPlace,
      window: isMain() ? 'main' : 'popup',
    });

    if (!yandex) {
      event.preventDefault();
      shell.openExternal(resolvedUrl);
    }
  };

  webContents.on('will-navigate', (event, url, isInPlace, isMainFrame) => {
    logNavigationEvent('will-navigate', event, url, { isInPlace, isMainFrame });
  });

  webContents.on('will-redirect', (event, url, isInPlace, isMainFrame) => {
    logNavigationEvent('will-redirect', event, url, { isInPlace, isMainFrame });
  });

  webContents.on('did-start-navigation', (event, url, isInPlace, isMainFrame) => {
    log('did-start-navigation', 'started', {
      url: typeof url === 'string' ? url : event?.url,
      isInPlace,
      isMainFrame,
      window: isMain() ? 'main' : 'popup',
    });
  });

  webContents.on('did-redirect-navigation', (event, url, httpResponseCode, httpStatusText) => {
    log('did-redirect-navigation', 'redirected', {
      url: typeof url === 'string' ? url : event?.url,
      httpResponseCode,
      httpStatusText,
      window: isMain() ? 'main' : 'popup',
    });
  });

  webContents.on('did-navigate', (_event, url, httpResponseCode, httpStatusText) => {
    log('did-navigate', 'navigated', {
      url,
      httpResponseCode,
      httpStatusText,
      window: isMain() ? 'main' : 'popup',
    });

    if (!isMain() && isMessengerHome(url)) {
      handleAuthPopupReturn(browserWindow, url);
    }
  });

  webContents.on('did-navigate-in-page', (_event, url, isMainFrame) => {
    log('did-navigate-in-page', 'in-page', {
      url,
      isMainFrame,
      window: isMain() ? 'main' : 'popup',
    });
  });

  webContents.on('did-finish-load', () => {
    log('did-finish-load', 'page loaded', {
      url: webContents.getURL(),
      window: isMain() ? 'main' : 'popup',
    });
  });

  webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (errorCode === -3) {
      log('did-fail-load', 'aborted', { errorCode, validatedURL, isMainFrame });
      return;
    }
    logCritical('did-fail-load', 'error', {
      errorCode,
      errorDescription,
      validatedURL,
      isMainFrame,
      window: isMain() ? 'main' : 'popup',
    });
  });

  webContents.on('render-process-gone', (_event, details) => {
    logCritical('render-process-gone', 'renderer crashed', {
      ...details,
      url: webContents.getURL(),
      window: isMain() ? 'main' : 'popup',
    });
  });

  webContents.on('unresponsive', () => {
    logCritical('unresponsive', 'renderer hung', { window: isMain() ? 'main' : 'popup' });
  });

  webContents.on('responsive', () => {
    log('responsive', 'renderer recovered', { window: isMain() ? 'main' : 'popup' });
  });
}

function attachWindowLifecycleLogging(window) {
  const role = window === mainWindow ? 'main' : 'popup';

  window.on('close', () => {
    log('window', 'close', { role });
  });

  window.on('closed', () => {
    log('window', 'closed', { role });
  });

  window.webContents.on('destroyed', () => {
    log('web-contents', 'destroyed', { role });
  });
}

function setupChildWindow(window) {
  attachNavigationHandlers(window.webContents, window);
  attachWindowLifecycleLogging(window);
  log('window', 'child window created', { url: window.webContents.getURL() });
}

function createWindow() {
  log('window', 'create main');

  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 800,
    minHeight: 600,
    title: 'Яндекс Мессенджер',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1a1a1a' : '#ffffff',
    webPreferences: getWebPreferences(),
    autoHideMenuBar: false,
    show: false,
  });

  attachNavigationHandlers(mainWindow.webContents, mainWindow);
  attachWindowLifecycleLogging(mainWindow);

  mainWindow.once('ready-to-show', () => {
    log('window', 'ready-to-show');
    mainWindow.show();
    mainWindow.focus();
  });

  log('load-url', 'initial', { url: MESSENGER_URL });
  mainWindow.loadURL(MESSENGER_URL);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function buildMenu() {
  const template = [
    {
      label: 'Файл',
      submenu: [
        {
          label: 'Перезагрузить',
          accelerator: 'CmdOrCtrl+R',
          click: () => mainWindow?.webContents.reload(),
        },
        {
          label: 'Принудительная перезагрузка',
          accelerator: 'CmdOrCtrl+Shift+R',
          click: () => mainWindow?.webContents.reloadIgnoringCache(),
        },
        { type: 'separator' },
        {
          label: 'Выход',
          accelerator: process.platform === 'darwin' ? 'Cmd+Q' : 'Alt+F4',
          click: () => app.quit(),
        },
      ],
    },
    {
      label: 'Правка',
      submenu: [
        { role: 'undo', label: 'Отменить' },
        { role: 'redo', label: 'Повторить' },
        { type: 'separator' },
        { role: 'cut', label: 'Вырезать' },
        { role: 'copy', label: 'Копировать' },
        { role: 'paste', label: 'Вставить' },
        { role: 'selectAll', label: 'Выделить всё' },
      ],
    },
    {
      label: 'Вид',
      submenu: [
        { role: 'resetZoom', label: 'Сбросить масштаб' },
        { role: 'zoomIn', label: 'Увеличить' },
        { role: 'zoomOut', label: 'Уменьшить' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Полноэкранный режим' },
        { role: 'toggleDevTools', label: 'Инструменты разработчика' },
      ],
    },
    {
      label: 'Окно',
      submenu: [
        { role: 'minimize', label: 'Свернуть' },
        { role: 'close', label: 'Закрыть' },
      ],
    },
    {
      label: 'Справка',
      submenu: [
        {
          label: 'Открыть лог навигации',
          click: () => {
            const logPath = getLogFilePath();
            if (logPath) {
              shell.openPath(logPath);
            }
          },
        },
        {
          label: 'Открыть в браузере',
          click: () => shell.openExternal(MESSENGER_URL),
        },
        {
          label: 'О программе',
          click: () => {
            const { dialog } = require('electron');
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: 'Яндекс Мессенджер',
              message: 'Yandex Messenger Desktop',
              detail: `Неофициальная обёртка для ${MESSENGER_URL}\n\nВерсия: ${app.getVersion()}\n\nЛог: ${getLogFilePath() || 'не создан'}`,
            });
          },
        },
      ],
    },
  ];

  if (process.platform === 'darwin') {
    template.unshift({
      label: app.getName(),
      submenu: [
        { role: 'about', label: 'О программе' },
        { type: 'separator' },
        { role: 'services', label: 'Сервисы' },
        { type: 'separator' },
        { role: 'hide', label: 'Скрыть' },
        { role: 'hideOthers', label: 'Скрыть остальные' },
        { role: 'unhide', label: 'Показать все' },
        { type: 'separator' },
        { role: 'quit', label: 'Выход' },
      ],
    });
  }

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function configureSession() {
  const chromeVersion = process.versions.chrome;
  const platform =
    process.platform === 'darwin'
      ? 'Macintosh; Intel Mac OS X 10_15_7'
      : process.platform === 'win32'
        ? 'Windows NT 10.0; Win64; x64'
        : 'X11; Linux x86_64';

  app.userAgentFallback =
    `Mozilla/5.0 (${platform}) AppleWebKit/537.36 ` +
    `(KHTML, like Gecko) Chrome/${chromeVersion} Safari/537.36`;

  const ses = session.fromPartition(PARTITION);

  ses.webRequest.onBeforeRedirect((details) => {
    if (details.resourceType === 'mainFrame' || details.resourceType === 'subFrame') {
      log('web-request-redirect', 'redirect', {
        url: details.url,
        redirectURL: details.redirectURL,
        statusCode: details.statusCode,
        resourceType: details.resourceType,
        method: details.method,
      });
    }
  });

  ses.webRequest.onCompleted((details) => {
    if (details.resourceType === 'mainFrame') {
      log('web-request-completed', 'main frame', {
        url: details.url,
        statusCode: details.statusCode,
        method: details.method,
      });
    }
  });

  ses.webRequest.onErrorOccurred((details) => {
    if (details.resourceType === 'mainFrame') {
      logCritical('web-request-error', details.error, {
        url: details.url,
        method: details.method,
      });
    }
  });

  ses.setPermissionRequestHandler((_webContents, permission, callback, details) => {
    log('permission-request', permission, {
      requestingUrl: details?.requestingUrl,
      externalURL: details?.externalURL,
    });
    const allowed = [
      'media',
      'notifications',
      'fullscreen',
      'clipboard-read',
      'clipboard-sanitized-write',
      'pointerLock',
      'keyboardLock',
    ];
    callback(allowed.includes(permission));
  });
}

process.on('uncaughtException', (error) => {
  logCritical('uncaught-exception', error.message, { stack: error.stack });
});

process.on('unhandledRejection', (reason) => {
  logCritical('unhandled-rejection', String(reason));
});

app.on('browser-window-created', (_event, window) => {
  if (window !== mainWindow) {
    setupChildWindow(window);
  }
});

app.on('render-process-gone', (_event, webContents, details) => {
  logCritical('app-render-process-gone', 'renderer gone', {
    url: webContents?.getURL?.(),
    ...details,
  });
});

app.on('child-process-gone', (_event, details) => {
  logCritical('child-process-gone', details.type, details);
});

app.whenReady().then(() => {
  initLogger(app);
  log('app', 'ready', {
    version: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    platform: process.platform,
    userData: app.getPath('userData'),
    logFile: getLogFilePath(),
  });

  configureSession();
  buildMenu();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('before-quit', () => {
  logCritical('app', 'before-quit');
  closeLogger();
});

app.on('window-all-closed', () => {
  log('app', 'window-all-closed', {
    mainWindowExists: Boolean(mainWindow),
    windowCount: BrowserWindow.getAllWindows().length,
  });
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.setAppUserModelId('ru.yandex.messenger.desktop');
