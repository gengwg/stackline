'use strict';

const path = require('node:path');
const { BaseWindow, WebContentsView, dialog, ipcMain, shell } = require('electron');

const { isEditableTarget } = require('./editable-target');
const { getHomeUrl } = require('./home-url');
const { calculateViewBounds } = require('./layout');
const { normalizePublicationOrigin } = require('./publication-store');
const { createShortcutMatcher, requiresEditableCheck } = require('./shortcuts');
const {
  isSuccessfulMainFrameResponse,
  popupNavigationOptions,
  shouldHandleExternalNavigation,
} = require('./navigation-policy');
const { TOOLBAR_URL } = require('./toolbar-protocol');
const {
  classifyUrl,
  isNavigationAction,
  isPermissionAllowed,
  isTrustedToolbarUrl,
} = require('./security-policy');

const HOME_URL = getHomeUrl(process.env);
const TOOLBAR_HEIGHT = 48;
const NAVIGATE_CHANNEL = 'stackline:navigate';
const STATE_CHANNEL = 'stackline:navigation-state';

function createStacklineWindow({ publicationStore }) {
  const window = new BaseWindow({
    width: 1100,
    height: 800,
    minWidth: 720,
    minHeight: 560,
    title: 'Stackline',
    backgroundColor: '#f4f1ed',
    autoHideMenuBar: true,
    show: false,
    icon: path.join(__dirname, '..', '..', 'assets', 'icon.png'),
  });

  const toolbar = new WebContentsView({
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      devTools: false,
      preload: path.join(__dirname, '..', 'preload', 'toolbar.js'),
    },
  });

  const content = new WebContentsView({
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInSubFrames: false,
      nodeIntegrationInWorker: false,
      sandbox: true,
      webSecurity: true,
      webviewTag: false,
      devTools: false,
      partition: 'persist:substack',
      spellcheck: true,
      safeDialogs: true,
      autoplayPolicy: 'document-user-activation-required',
    },
  });

  window.contentView.addChildView(toolbar);
  window.contentView.addChildView(content);

  const toolbarUrl = TOOLBAR_URL;
  let currentUrl = HOME_URL;
  let loading = true;
  let errorMessage = '';
  let closed = false;
  let lastResponseCode = null;
  const shortcutMatcher = createShortcutMatcher();
  let shortcutGeneration = 0;
  let shortcutQueue = Promise.resolve();

  function resetShortcuts() {
    shortcutGeneration += 1;
    shortcutMatcher.reset();
  }

  function layout() {
    const { width, height } = window.getContentBounds();
    const bounds = calculateViewBounds(width, height, TOOLBAR_HEIGHT);
    toolbar.setBounds(bounds.toolbar);
    content.setBounds(bounds.content);
  }

  function sendState() {
    if (closed || toolbar.webContents.isDestroyed()) return;

    let hostname = 'substack.com';
    try {
      hostname = new URL(currentUrl).hostname;
    } catch {
      // Keep the neutral location if a failed navigation left no valid URL.
    }

    toolbar.webContents.send(STATE_CHANNEL, {
      canGoBack: content.webContents.navigationHistory.canGoBack(),
      canGoForward: content.webContents.navigationHistory.canGoForward(),
      loading,
      hostname,
      error: errorMessage,
    });
  }

  function showError(message) {
    errorMessage = message;
    loading = false;
    sendState();
  }

  function load(url, options = {}) {
    resetShortcuts();
    errorMessage = '';
    loading = true;
    lastResponseCode = null;
    sendState();
    content.webContents.loadURL(url, options).catch(() => {
      showError('Substack could not be loaded. Check your connection and retry.');
    });
  }

  function openExternal(url) {
    if (classifyUrl(url) === 'blocked') {
      showError('Blocked an unsafe or unsupported link.');
      return;
    }

    shell.openExternal(url).catch(() => {
      showError('The link could not be opened in your browser.');
    });
  }

  function showDialog(options) {
    if (closed) return;
    dialog.showMessageBox(window, { buttons: ['Close'], noLink: true, ...options }).catch(() => {});
  }

  function showShortcuts() {
    showDialog({
      title: 'Stackline shortcuts',
      message: 'Keyboard shortcuts',
      detail: [
        'n — New post for your default publication',
        'g then d — Default publication dashboard',
        'g then h — Substack Home',
        'g then e — Explore',
        'g then b — Saved',
        'g then a — Activity',
        '? — Show this guide',
        '',
        'Ctrl+, — Use the current publication as your default',
        'Alt+Left / Alt+Right — Back / Forward',
        'Ctrl+R — Reload',
        'Alt+Home — Home',
        'Ctrl+O — Open current page in your browser',
        '',
        'Letter shortcuts pause while you type. Complete g sequences within one second.',
      ].join('\n'),
    });
  }

  function setDefaultPublication() {
    const publicationOrigin = normalizePublicationOrigin(currentUrl);
    if (publicationOrigin === null) {
      showDialog({
        type: 'warning',
        title: 'Default publication',
        message: 'Open your publication before choosing it as the default.',
        detail: 'Open https://your-publication.substack.com, then press Ctrl+, again.',
      });
      return;
    }

    try {
      publicationStore.set(publicationOrigin);
      showDialog({
        title: 'Default publication',
        message: `Default publication set to ${publicationOrigin}.`,
        detail: 'n now starts a new draft for this publication.',
      });
    } catch {
      showDialog({
        type: 'error',
        title: 'Default publication',
        message: 'The default publication could not be saved. Check local storage permissions and retry.',
      });
    }
  }

  function openPublication(pathname) {
    const publicationOrigin = publicationStore.get();
    if (publicationOrigin === null) {
      showDialog({
        type: 'warning',
        title: 'Default publication',
        message: 'Choose a default publication before using author shortcuts.',
        detail: 'Open your publication in Stackline, then press Ctrl+,.',
      });
      return;
    }
    load(`${publicationOrigin}${pathname}`);
  }

  function navigate(action) {
    switch (action) {
      case 'back':
        if (content.webContents.navigationHistory.canGoBack()) {
          content.webContents.navigationHistory.goBack();
        }
        break;
      case 'forward':
        if (content.webContents.navigationHistory.canGoForward()) {
          content.webContents.navigationHistory.goForward();
        }
        break;
      case 'reload':
        errorMessage = '';
        content.webContents.reload();
        break;
      case 'home':
        load(HOME_URL);
        break;
      case 'new-post':
        openPublication('/publish/post');
        break;
      case 'dashboard':
        openPublication('/publish');
        break;
      case 'explore':
      case 'saved':
      case 'activity':
        load(new URL(`/${action}`, HOME_URL).href);
        break;
      case 'shortcuts':
        showShortcuts();
        break;
      case 'open-external':
        openExternal(currentUrl);
        break;
    }
  }

  function onNavigate(event, action) {
    const senderUrl = event.senderFrame === null ? '' : event.senderFrame.url;
    if (
      event.sender !== toolbar.webContents ||
      !isTrustedToolbarUrl(senderUrl, toolbarUrl) ||
      !isNavigationAction(action)
    ) {
      return;
    }
    navigate(action);
  }

  function onBeforeInput(event, input) {
    const generation = shortcutGeneration;
    const receivedAt = Date.now();
    shortcutQueue = shortcutQueue.then(async () => {
      if (closed || generation !== shortcutGeneration) return;

      if (requiresEditableCheck(input) && await isEditableTarget(content.webContents)) {
        shortcutMatcher.reset();
        return;
      }
      if (closed || generation !== shortcutGeneration) return;

      const action = shortcutMatcher.match(input, receivedAt);
      if (action !== null) navigate(action);
    }).catch(() => {
      shortcutMatcher.reset();
    });
  }

  function guardNavigation(event, url) {
    if (!shouldHandleExternalNavigation(event.isMainFrame)) return;

    const classification = classifyUrl(url);
    if (classification === 'app') return;

    event.preventDefault();
    if (classification === 'external') {
      openExternal(url);
    } else {
      showError('Blocked an unsafe or unsupported link.');
    }
  }

  ipcMain.on(NAVIGATE_CHANNEL, onNavigate);
  window.on('resize', layout);
  window.on('blur', resetShortcuts);
  window.once('show', () => {
    console.log('stackline:window-ready');
  });
  window.on('closed', () => {
    closed = true;
    resetShortcuts();
    ipcMain.removeListener(NAVIGATE_CHANNEL, onNavigate);
    toolbar.webContents.close();
    content.webContents.close();
  });

  toolbar.webContents.on('did-finish-load', () => {
    console.log('stackline:toolbar-loaded');
  });
  toolbar.webContents.on('render-process-gone', () => {
    console.log('stackline:toolbar-crashed');
    if (!closed) window.close();
  });

  content.webContents.on('will-navigate', guardNavigation);
  content.webContents.on('will-redirect', guardNavigation);
  content.webContents.on('before-input-event', onBeforeInput);
  content.webContents.setWindowOpenHandler((details) => {
    const navigation = popupNavigationOptions(details);
    if (navigation.externalPostBlocked || navigation.invalidPostBody) {
      showError('Blocked an unsafe or unsupported form submission.');
      return { action: 'deny' };
    }

    const classification = classifyUrl(navigation.url);
    if (classification === 'app') load(navigation.url, navigation.options);
    if (classification === 'external') openExternal(navigation.url);
    if (classification === 'blocked') showError('Blocked an unsafe or unsupported link.');
    return { action: 'deny' };
  });

  content.webContents.on('did-start-loading', () => {
    resetShortcuts();
    loading = true;
    errorMessage = '';
    lastResponseCode = null;
    sendState();
  });
  content.webContents.on('did-stop-loading', () => {
    loading = false;
    currentUrl = content.webContents.getURL();
    sendState();
  });
  content.webContents.on('did-navigate', (event, url, httpResponseCode) => {
    lastResponseCode = httpResponseCode;
    currentUrl = content.webContents.getURL();
    sendState();
  });
  content.webContents.on('did-navigate-in-page', () => {
    currentUrl = content.webContents.getURL();
    sendState();
  });
  content.webContents.on('did-finish-load', () => {
    currentUrl = content.webContents.getURL();
    if (!isSuccessfulMainFrameResponse(lastResponseCode)) {
      console.log(`stackline:content-load-failed:${lastResponseCode === null ? 'unknown' : lastResponseCode}`);
      showError('Substack returned an HTTP error. Try reloading.');
      return;
    }

    errorMessage = '';
    let hostname = 'unknown';
    try {
      hostname = new URL(currentUrl).hostname;
    } catch {
      // Log only a fixed fallback, never the invalid URL.
    }
    console.log(`stackline:content-loaded:${hostname}`);
    sendState();
  });
  content.webContents.on('did-fail-load', (event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (isMainFrame && errorCode !== -3) {
      console.log(`stackline:content-load-failed:${errorCode}`);
      showError('Substack could not be loaded. Check your connection and retry.');
    }
  });
  content.webContents.on('render-process-gone', () => {
    showError('The Substack view stopped unexpectedly. Use Reload to try again.');
  });

  const contentSession = content.webContents.session;
  contentSession.setPermissionCheckHandler((webContents, permission, requestingOrigin, details) => {
    return isPermissionAllowed(permission, details.requestingUrl || requestingOrigin);
  });
  contentSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const requestingUrl = details.requestingUrl || webContents.getURL();
    callback(isPermissionAllowed(permission, requestingUrl));
  });

  layout();
  window.show();
  toolbar.webContents.loadURL(TOOLBAR_URL).catch(() => {
    console.log('stackline:toolbar-load-failed');
    window.close();
  });
  load(HOME_URL);

  return {
    window,
    navigate,
    setDefaultPublication,
    showShortcuts,
    show() {
      if (window.isMinimized()) window.restore();
      window.show();
      window.focus();
    },
  };
}

module.exports = { createStacklineWindow, HOME_URL };
