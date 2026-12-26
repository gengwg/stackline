'use strict';

const path = require('node:path');
const { app, BaseWindow, WebContentsView, dialog, ipcMain, nativeTheme, shell } = require('electron');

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
const SHORTCUT_INPUT_CHANNEL = 'stackline:shortcut-input';
const FOCUS_SYNC_CHANNEL = 'stackline:focus-sync';
const ROOT_APPROVAL_CHANNEL = 'stackline:root-approval';
const ROOT_INSPECTION_TIMEOUT_MS = 2000;
const SHORTCUT_TARGETS = new Set(['editable', 'native', 'root']);

function wallTime() {
  return performance.timeOrigin + performance.now();
}

function createStacklineWindow({ publicationStore }) {
  const window = new BaseWindow({
    width: 1100,
    height: 800,
    minWidth: 720,
    minHeight: 560,
    title: 'Stackline',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1f1f1d' : '#f4f1ed',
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
      preload: path.join(__dirname, '..', 'preload', 'content.js'),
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
  let loadStartedAt = null;
  let loadStoppedAt = null;
  let errorMessage = '';
  let closed = false;
  let lastResponseCode = null;
  const shortcutMatcher = createShortcutMatcher();
  let shortcutGeneration = 0;
  let shortcutResetAt = wallTime();
  let shortcutQueue = Promise.resolve();
  let activeContextId = null;
  const retiredContextIds = new Set();
  let latestFocusRevision = 0;
  let focusSyncSequence = 0;
  const pendingFocusRevisions = new Map();
  const approvedRootKeys = new Map();

  function resetShortcuts() {
    shortcutGeneration += 1;
    shortcutResetAt = wallTime();
    shortcutMatcher.reset();
    for (const resolve of pendingFocusRevisions.values()) resolve(null);
    pendingFocusRevisions.clear();
    approvedRootKeys.clear();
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
      version: app.getVersion(),
    });
  }

  function showError(message) {
    errorMessage = message;
    sendState();
  }

  function startLoading({ sameDocument = false } = {}) {
    if (!loading) {
      loadStartedAt = wallTime();
      loadStoppedAt = null;
      resetShortcuts();
    }
    loading = true;
    errorMessage = '';
    if (!sameDocument) lastResponseCode = null;
    sendState();
  }

  // What the user last asked for, to repeat if they choose to leave a page that
  // has unsaved changes. Unknown for a link inside the page.
  let repeat = null;
  let asking = false;
  let leaving = false;

  function attempt(run, { inPage = false } = {}) {
    repeat = { run, inPage };
    run();
  }

  function load(url, options = {}) {
    repeat = { run: () => load(url, options), inPage: false };
    loadStartedAt = wallTime();
    loadStoppedAt = null;
    resetShortcuts();
    errorMessage = '';
    loading = true;
    lastResponseCode = null;
    sendState();
    content.webContents.loadURL(url, options).catch((error) => {
      // -3 is a load replaced by another one, -2 a redirect or download that left this view.
      if (error.errno === -3 || error.errno === -2) return;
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
        'n — New note',
        'g then p — New post for your default publication',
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
        detail: 'Open https://your-publication.substack.com, then press Ctrl and comma (Ctrl + ,) again.',
      });
      return;
    }

    try {
      publicationStore.set(publicationOrigin);
      showDialog({
        title: 'Default publication',
        message: `Default publication set to ${publicationOrigin}.`,
        detail: 'g then p now starts a new post for this publication.',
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
        message: 'Stackline does not know your publication yet.',
        detail: 'Open your publication\'s dashboard in Stackline once and it will be remembered. '
          + 'Or open any page of your publication and press Ctrl and comma (Ctrl + ,).',
      });
      return;
    }
    load(`${publicationOrigin}${pathname}`);
  }

  function navigate(action) {
    switch (action) {
      case 'back':
        if (content.webContents.navigationHistory.canGoBack()) {
          attempt(() => content.webContents.navigationHistory.goBack(), { inPage: true });
        }
        break;
      case 'forward':
        if (content.webContents.navigationHistory.canGoForward()) {
          attempt(() => content.webContents.navigationHistory.goForward(), { inPage: true });
        }
        break;
      case 'reload':
        errorMessage = '';
        attempt(() => content.webContents.reload());
        break;
      case 'home':
        load(HOME_URL);
        break;
      case 'new-note':
        load(new URL('/?action=compose', HOME_URL).href);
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

  function isShortcutContextCurrent(message, generation) {
    return !closed && !loading && generation === shortcutGeneration && latestFocusRevision === message.revision;
  }

  function inputGeneration(message) {
    if (
      loadStartedAt !== null &&
      message.receivedAt >= loadStartedAt &&
      (loadStoppedAt === null || message.receivedAt <= loadStoppedAt)
    ) {
      return -1;
    }
    return message.receivedAt > shortcutResetAt ? shortcutGeneration : -1;
  }

  function requestFocusRevision() {
    return new Promise((resolve) => {
      const requestId = ++focusSyncSequence;
      const timeout = setTimeout(() => {
        if (pendingFocusRevisions.delete(requestId)) resolve(null);
      }, 500);
      pendingFocusRevisions.set(requestId, (revision) => {
        clearTimeout(timeout);
        resolve(revision);
      });
      content.webContents.send(FOCUS_SYNC_CHANNEL, requestId);
    });
  }

  function inspectRootKey(message) {
    const generation = inputGeneration(message);
    const approvalKey = `${message.contextId}:${message.requestId}`;
    const expiresAt = message.receivedAt + ROOT_INSPECTION_TIMEOUT_MS;
    const inspection = shortcutQueue.then(async () => {
      if (!isShortcutContextCurrent(message, generation) || wallTime() >= expiresAt) {
        shortcutMatcher.reset();
        return false;
      }
      if (await isEditableTarget(content.webContents, Math.max(0, expiresAt - wallTime())) || wallTime() >= expiresAt) {
        shortcutMatcher.reset();
        return false;
      }
      if (
        await requestFocusRevision() !== message.revision ||
        !isShortcutContextCurrent(message, generation) ||
        wallTime() >= expiresAt
      ) {
        shortcutMatcher.reset();
        return false;
      }
      approvedRootKeys.set(approvalKey, {
        generation,
        revision: message.revision,
        receivedAt: message.receivedAt,
        expiresAt,
      });
      setTimeout(() => approvedRootKeys.delete(approvalKey), expiresAt - wallTime());
      return true;
    }).catch(() => {
      shortcutMatcher.reset();
      return false;
    });
    shortcutQueue = inspection;
    return inspection;
  }

  function queueShortcut(message) {
    const generation = inputGeneration(message);
    shortcutQueue = shortcutQueue.then(async () => {
      if (!isShortcutContextCurrent(message, generation)) {
        shortcutMatcher.reset();
        return;
      }

      if (requiresEditableCheck(message.input)) {
        if (message.target === 'editable') {
          shortcutMatcher.reset();
          return;
        }
        // Root approval already synchronized this revision.
        if (message.target === 'native' && await requestFocusRevision() !== message.revision) {
          shortcutMatcher.reset();
          return;
        }
      }
      if (!isShortcutContextCurrent(message, generation)) {
        shortcutMatcher.reset();
        return;
      }

      const action = shortcutMatcher.match(message.input, message.receivedAt);
      if (action !== null) navigate(action);
    }).catch(() => {
      shortcutMatcher.reset();
    });
  }

  function onShortcutMessage(event, message) {
    if (
      event.sender !== content.webContents ||
      event.senderFrame !== content.webContents.mainFrame ||
      closed ||
      message === null ||
      typeof message !== 'object'
    ) {
      return;
    }

    if (message.type === 'focus' && Number.isSafeInteger(message.revision)) {
      if (typeof message.contextId !== 'string') return;
      if (message.revision === 1 && message.contextId !== activeContextId) {
        if (retiredContextIds.has(message.contextId)) return;
        if (activeContextId !== null) retiredContextIds.add(activeContextId);
        activeContextId = message.contextId;
      }
      if (message.contextId !== activeContextId) return;
      latestFocusRevision = message.revision;
      return;
    }
    if (message.contextId !== activeContextId) return;
    if (message.type === 'sync' && Number.isSafeInteger(message.requestId)) {
      const resolve = pendingFocusRevisions.get(message.requestId);
      pendingFocusRevisions.delete(message.requestId);
      if (resolve) resolve(message.revision);
      return;
    }
    if (message.type === 'inspect-root') {
      if (
        typeof message.contextId !== 'string' ||
        message.contextId.length === 0 ||
        !Number.isSafeInteger(message.requestId) ||
        !Number.isSafeInteger(message.revision) ||
        !Number.isFinite(message.receivedAt)
      ) {
        return;
      }
      inspectRootKey(message).then((approved) => {
        if (closed || content.webContents.isDestroyed()) return;
        content.webContents.send(ROOT_APPROVAL_CHANNEL, {
          contextId: message.contextId,
          requestId: message.requestId,
          approved,
        });
      }).catch(() => {});
      return;
    }
    if (
      message.type !== 'key' ||
      !Number.isSafeInteger(message.revision) ||
      !Number.isFinite(message.receivedAt) ||
      !SHORTCUT_TARGETS.has(message.target) ||
      message.input === null ||
      typeof message.input !== 'object'
    ) {
      return;
    }
    if (message.target === 'root') {
      const approvalKey = `${message.contextId}:${message.approvalId}`;
      const approval = approvedRootKeys.get(approvalKey);
      approvedRootKeys.delete(approvalKey);
      if (
        approval === undefined ||
        approval.generation !== inputGeneration(message) ||
        approval.revision !== message.revision ||
        approval.receivedAt !== message.receivedAt ||
        approval.expiresAt <= wallTime()
      ) {
        shortcutMatcher.reset();
        return;
      }
    }
    if (loading) {
      shortcutMatcher.reset();
      return;
    }
    queueShortcut(message);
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
  ipcMain.on(SHORTCUT_INPUT_CHANNEL, onShortcutMessage);
  window.on('resize', layout);
  window.on('blur', resetShortcuts);
  window.once('show', () => {
    console.log('stackline:window-ready');
  });
  window.on('closed', () => {
    closed = true;
    resetShortcuts();
    ipcMain.removeListener(NAVIGATE_CHANNEL, onNavigate);
    ipcMain.removeListener(SHORTCUT_INPUT_CHANNEL, onShortcutMessage);
    toolbar.webContents.close();
    if (!contentGone) content.webContents.close();
  });

  // Close the page first, so it can ask about unsaved changes.
  let contentGone = false;
  window.on('close', (event) => {
    if (contentGone) return;
    event.preventDefault();
    if (asking) return;
    attempt(() => content.webContents.close({ waitForBeforeUnload: true }));
  });
  content.webContents.once('destroyed', () => {
    contentGone = true;
    if (!closed) window.close();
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

  content.webContents.on('did-start-navigation', (details) => {
    if (details.isMainFrame) startLoading({ sameDocument: details.isSameDocument });
  });
  content.webContents.on('did-start-loading', () => {
    if (content.webContents.isLoadingMainFrame()) startLoading();
  });
  content.webContents.on('did-stop-loading', () => {
    if (content.webContents.isLoadingMainFrame() || loadStartedAt === null || loadStoppedAt !== null) return;
    repeat = null;
    loadStoppedAt = wallTime();
    loading = false;
    currentUrl = content.webContents.getURL();
    sendState();
  });
  content.webContents.on('did-fail-load', (event, errorCode, errorDescription, validatedUrl, isMainFrame) => {
    if (!isMainFrame) return;
    loadStoppedAt = wallTime();
    loading = false;
    lastResponseCode = null;
    currentUrl = content.webContents.getURL();
    sendState();
  });
  content.webContents.on('did-navigate', (event, url, httpResponseCode) => {
    repeat = null;
    leaving = false;
    lastResponseCode = httpResponseCode;
    currentUrl = content.webContents.getURL();
    sendState();
  });
  content.webContents.on('did-navigate-in-page', (event, url, isMainFrame) => {
    if (isMainFrame) {
      // Only Back and Forward can end here; a page may also do this while it closes.
      if (repeat?.inPage) repeat = null;
      if (!content.webContents.isLoadingMainFrame() && loadStartedAt !== null && loadStoppedAt === null) {
        loadStoppedAt = wallTime();
        loading = false;
      }
      resetShortcuts();
    }
    currentUrl = content.webContents.getURL();
    sendState();
  });
  content.webContents.on('did-finish-load', () => {
    currentUrl = content.webContents.getURL();
    // Chromium's own error page also finishes loading; did-fail-load has said why.
    if (lastResponseCode === null && errorMessage !== '') return;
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
    try {
      publicationStore.adoptFromDashboard(currentUrl);
    } catch {
      console.log('stackline:default-publication-not-saved');
    }
    sendState();
  });
  content.webContents.on('did-fail-load', (event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (isMainFrame && errorCode !== -3) {
      console.log(`stackline:content-load-failed:${errorCode}`);
      showError('Substack could not be loaded. Check your connection and retry.');
    }
  });
  // Without this, a page with unsaved changes silently blocks Back, Reload and Home.
  content.webContents.on('will-prevent-unload', (event) => {
    if (leaving) {
      leaving = false;
      event.preventDefault();
      return;
    }
    if (asking) return;
    asking = true;
    const again = repeat;
    repeat = null;
    loading = false;
    sendState();
    window.show();
    // Not the synchronous box: it stops the whole app, so a second close or quit
    // is acted on after the answer, even when that was Stay.
    dialog.showMessageBox(window, {
      type: 'question',
      message: 'Leave this page?',
      detail: again === null
        ? 'Changes you made may not be saved. To leave, choose Leave and open the link again.'
        : 'Changes you made may not be saved.',
      buttons: ['Stay', 'Leave'],
      defaultId: 0,
      cancelId: 0,
    }).then(({ response }) => {
      asking = false;
      if (response !== 1 || closed) return;
      leaving = true;
      setTimeout(() => { leaving = false; }, 10_000).unref();
      again?.run();
    }).catch(() => {
      asking = false;
    });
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
