#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { createSubstackFixtureServer } = require('./local-substack-fixture.cjs');
const { cleanupSmokeProfile, createIsolatedSmokeEnvironment } = require('./smoke-profile.cjs');

const root = path.resolve(__dirname, '..');

async function runElectronSmoke() {
  const { app, dialog, ipcMain, nativeTheme, webContents } = require('electron');
  const { createStacklineWindow } = require('../src/main/window');
  const { registerToolbarProtocol, registerToolbarSchemePrivileges } = require('../src/main/toolbar-protocol');
  const origin = process.env.STACKLINE_SMOKE_URL.replace(/\/$/, '');
  const noteUrl = `${origin}/?action=compose`;
  const loadedUrls = [];
  const publicationStore = {
    get: () => origin,
    set: () => origin,
    adoptFromDashboard: (url) => { loadedUrls.push(url); },
  };

  function contentView() {
    return webContents.getAllWebContents().find((contents) => {
      return !contents.isDestroyed() && contents.getURL().startsWith(origin);
    });
  }

  async function waitFor(predicate, message, timeoutMs = 6000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const value = await predicate();
      if (value) return value;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    throw new Error(message);
  }

  function key(contents, value) {
    contents.sendInputEvent({ type: 'keyDown', keyCode: value });
    contents.sendInputEvent({ type: 'char', keyCode: value });
    contents.sendInputEvent({ type: 'keyUp', keyCode: value });
  }

  function delayNativeFocus(contents, delayMs) {
    let markEntered;
    const entered = new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error(`Native focus inspection was not entered for the ${delayMs}ms delay.`)), 3000);
      markEntered = () => {
        clearTimeout(timeout);
        resolve();
      };
    });
    const original = contents.debugger.sendCommand;
    contents.debugger.sendCommand = async function (method, params) {
      if (method === 'Accessibility.getFullAXTree') {
        markEntered();
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
      return original.call(this, method, params);
    };
    return {
      entered,
      restore() { contents.debugger.sendCommand = original; },
    };
  }

  function deferNativeFocus(contents) {
    let markEntered;
    let releaseCommand;
    const entered = new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Deferred native focus inspection was not entered.')), 3000);
      markEntered = () => {
        clearTimeout(timeout);
        resolve();
      };
    });
    const gate = new Promise((resolve) => { releaseCommand = resolve; });
    const original = contents.debugger.sendCommand;
    contents.debugger.sendCommand = async function (method, params) {
      if (method === 'Accessibility.getFullAXTree') {
        markEntered();
        await gate;
      }
      return original.call(this, method, params);
    };
    return {
      entered,
      release() { releaseCommand(); },
      restore() { contents.debugger.sendCommand = original; },
    };
  }

  try {
    registerToolbarSchemePrivileges();
    await app.whenReady();
    registerToolbarProtocol();
    const observedMessages = [];
    ipcMain.on('stackline:shortcut-input', (event, message) => {
      observedMessages.push(message);
    });
    createStacklineWindow({ publicationStore });
    const content = await waitFor(contentView, 'The local content view did not start.');
    await waitFor(() => content.getURL() === `${origin}/` && !content.isLoading(), 'The fixture home page did not load.');

    key(content, 'g');
    key(content, 'e');
    await waitFor(() => content.getURL() === `${origin}/explore`, 'g then e did not open Explore.');

    async function assertTypingIsSafe(focusExpression, valueExpression, label) {
      await content.executeJavaScript(`${focusExpression}; true`);
      key(content, 'n');
      await new Promise((resolve) => setTimeout(resolve, 250));
      assert.equal(content.getURL(), `${origin}/explore`, `n navigated away from ${label}.`);
      assert.equal(await content.executeJavaScript(valueExpression), 'n', label);
    }

    async function assertRootKeyRefused(messageIndex, label) {
      const terminal = await waitFor(
        () => observedMessages.slice(messageIndex).find((message) => message.type === 'key'),
        `${label} was not settled.`,
      );
      assert.equal(terminal.target, 'editable', `${label} was approved.`);
      assert.equal(terminal.input.key, '', `${label} was not redacted.`);
      assert.equal(
        observedMessages.slice(messageIndex).some((message) => message.input?.key === 'n'),
        false,
        `${label} leaked a key value.`,
      );
    }

    await assertTypingIsSafe(
      "document.getElementById('plain-input').focus()",
      "document.getElementById('plain-input').value",
      'a light-DOM input',
    );
    await assertTypingIsSafe(
      "document.getElementById('plain-editor').focus()",
      "document.getElementById('plain-editor').textContent",
      'contenteditable',
    );
    await assertTypingIsSafe(
      "document.getElementById('open-host').shadowRoot.querySelector('input').focus()",
      "document.getElementById('open-host').shadowRoot.querySelector('input').value",
      'an open shadow editor',
    );
    await assertTypingIsSafe(
      'window.closedInput.focus()',
      'window.closedInput.value',
      'a closed custom-element shadow editor',
    );
    await assertTypingIsSafe(
      'window.closedPlainInput.focus()',
      'window.closedPlainInput.value',
      'a closed plain-element shadow editor',
    );
    await assertTypingIsSafe(
      "document.getElementById('child-frame').contentDocument.querySelector('input').focus()",
      "document.getElementById('child-frame').contentDocument.querySelector('input').value",
      'a child-frame editor',
    );

    await content.executeJavaScript(`
      document.getElementById('child-frame').contentDocument.querySelector('input').blur();
      document.activeElement.blur();
      true;
    `);
    key(content, 'n');
    await waitFor(() => content.getURL() === noteUrl && !content.isLoading(), 'n did not open the Note composer.');
    assert.equal(loadedUrls.includes(noteUrl), true, 'the loaded page was not checked for a dashboard.');

    key(content, 'g');
    key(content, 'p');
    await waitFor(() => content.getURL() === `${origin}/publish/post` && !content.isLoading(), 'g then p did not open a new post.');
    await waitFor(() => loadedUrls.includes(`${origin}/publish/post`), 'a loaded dashboard was not offered as the default publication.');
    await content.loadURL(`${origin}/publish/denied`).catch(() => {});
    await waitFor(() => content.getURL() === `${origin}/publish/denied` && !content.isLoading(), 'The refused dashboard did not load.');
    assert.equal(loadedUrls.includes(`${origin}/publish/denied`), false, 'a refused dashboard was offered as the default publication.');

    const raceDelay = delayNativeFocus(content, 200);
    key(content, 'g');
    await raceDelay.entered;
    content.loadURL(`${origin}/`).catch(() => {});
    await waitFor(() => content.getURL() === `${origin}/` && !content.isLoading(), 'The race fixture did not load.');
    raceDelay.restore();
    key(content, 'e');
    await new Promise((resolve) => setTimeout(resolve, 250));
    assert.equal(content.getURL(), `${origin}/`, 'navigation did not invalidate a pending g sequence.');

    const staleDocumentDelay = deferNativeFocus(content);
    key(content, 'g');
    await staleDocumentDelay.entered;
    const nextDocument = content.loadURL(`${origin}/explore`);
    await nextDocument;
    await waitFor(() => !content.isLoading(), 'The fresh document did not finish loading.');
    const freshRequestIndex = observedMessages.length;
    key(content, 'n');
    await waitFor(
      () => observedMessages.slice(freshRequestIndex).some((message) => message.type === 'inspect-root'),
      'The fresh document did not request root inspection.',
    );
    staleDocumentDelay.release();
    staleDocumentDelay.restore();
    await waitFor(() => content.getURL() === noteUrl && !content.isLoading(), 'a stale document response settled a fresh key.');
    await content.loadURL(`${origin}/`);
    await waitFor(() => !content.isLoading(), 'The timeout fixture did not reload.');

    const timeoutDelay = delayNativeFocus(content, 1100);
    const timeoutStarted = Date.now();
    key(content, 'g');
    await timeoutDelay.entered;
    timeoutDelay.restore();
    const remaining = 1050 - (Date.now() - timeoutStarted);
    if (remaining > 0) await new Promise((resolve) => setTimeout(resolve, remaining));
    key(content, 'e');
    await new Promise((resolve) => setTimeout(resolve, 250));
    assert.equal(content.getURL(), `${origin}/`, 'a physically expired g sequence was dispatched.');

    const rootTimeoutDelay = delayNativeFocus(content, 2100);
    key(content, 'g');
    await rootTimeoutDelay.entered;
    rootTimeoutDelay.restore();
    await content.executeJavaScript("document.getElementById('plain-button').focus(); true");
    key(content, 'n');
    await waitFor(() => content.getURL() === noteUrl && !content.isLoading(), 'a root timeout dropped a queued native key.');
    await content.loadURL(`${origin}/`);
    await waitFor(() => !content.isLoading(), 'The in-page fixture did not reload.');

    const staleNativeDelay = delayNativeFocus(content, 2100);
    key(content, 'g');
    await staleNativeDelay.entered;
    staleNativeDelay.restore();
    await content.executeJavaScript("document.getElementById('plain-button').focus(); true");
    const staleNativeMessageIndex = observedMessages.length;
    key(content, 'n');
    await content.executeJavaScript("history.pushState({}, '', '/stale-native'); true");
    const staleNativeTerminal = await waitFor(
      () => observedMessages.slice(staleNativeMessageIndex).find((message) => message.target === 'native'),
      'The queued native key was not released.',
    );
    assert.equal(staleNativeTerminal.input.key, 'n');
    let staleNativeDialogs = 0;
    const originalStaleNativeDialog = dialog.showMessageBox;
    dialog.showMessageBox = async () => {
      staleNativeDialogs += 1;
      return { response: 0 };
    };
    key(content, '?');
    await waitFor(() => staleNativeDialogs === 1, 'in-page navigation revalidated a queued native key.');
    dialog.showMessageBox = originalStaleNativeDialog;
    assert.equal(content.getURL(), `${origin}/stale-native`, 'a stale native key navigated after pushState.');
    await content.executeJavaScript(`
      document.getElementById('plain-button').blur();
      document.activeElement.blur();
      true;
    `);

    let spaDidStartLoading = false;
    const onSpaDidStartLoading = () => { spaDidStartLoading = true; };
    content.on('did-start-loading', onSpaDidStartLoading);
    key(content, 'g');
    await new Promise((resolve) => setTimeout(resolve, 250));
    const onEarlySpaNavigation = (details) => {
      if (details.isMainFrame && details.isSameDocument) key(content, 'e');
    };
    content.on('did-start-navigation', onEarlySpaNavigation);
    await content.executeJavaScript("history.pushState({}, '', '/in-page'); true");
    content.off('did-start-navigation', onEarlySpaNavigation);
    await waitFor(() => content.getURL() === `${origin}/in-page`, 'The in-page fixture did not load.');
    await waitFor(() => spaDidStartLoading, 'pushState did not emit the existing loading reset.');
    content.off('did-start-loading', onSpaDidStartLoading);
    key(content, 'e');
    await new Promise((resolve) => setTimeout(resolve, 250));
    assert.equal(content.getURL(), `${origin}/in-page`, 'in-page navigation did not invalidate a g sequence.');

    key(content, 'g');
    await new Promise((resolve) => setTimeout(resolve, 250));
    const interveningDelay = delayNativeFocus(content, 200);
    let interveningDialogs = 0;
    const originalShowMessageBox = dialog.showMessageBox;
    dialog.showMessageBox = async () => {
      interveningDialogs += 1;
      return { response: 0 };
    };
    key(content, '?');
    await interveningDelay.entered;
    await content.executeJavaScript(`
      document.getElementById('plain-input').focus();
      document.getElementById('plain-input').blur();
      true;
    `);
    interveningDelay.restore();
    key(content, 'h');
    await new Promise((resolve) => setTimeout(resolve, 250));
    assert.equal(content.getURL(), `${origin}/in-page`, 'a refused key left an earlier g prefix armed.');
    dialog.showMessageBox = originalShowMessageBox;
    assert.equal(interveningDialogs, 0, 'the intervening help key was not refused.');

    key(content, 'g');
    key(content, 'e');
    await waitFor(() => content.getURL() === `${origin}/explore`, 'a fresh shortcut failed after pushState.');

    await content.executeJavaScript(`(() => {
      const input = document.createElement('input');
      document.body.attachShadow({ mode: 'closed' }).appendChild(input);
      window.bodyClosedInput = input;
      input.focus();
      return true;
    })()`);
    const bodyClosedMessageIndex = observedMessages.length;
    key(content, 'n');
    await assertRootKeyRefused(bodyClosedMessageIndex, 'The body-level closed-shadow key');
    assert.equal(await content.executeJavaScript('window.bodyClosedInput.value'), 'n');
    assert.equal(content.getURL(), `${origin}/explore`, 'n navigated away from a body-level closed-shadow editor.');

    await content.loadURL(`${origin}/explore`);
    await waitFor(() => !content.isLoading(), 'The link fixture did not load.');
    await content.executeJavaScript(`(() => {
      const root = document.body.attachShadow({ mode: 'closed' });
      const editable = document.createElement('a');
      editable.contentEditable = 'true';
      window.editableShadowLink = editable;
      root.appendChild(editable);
      const inheritedContainer = document.createElement('div');
      inheritedContainer.contentEditable = 'true';
      const inherited = document.createElement('a');
      inherited.href = '#';
      inherited.tabIndex = 0;
      inheritedContainer.appendChild(inherited);
      window.inheritedShadowEditor = inheritedContainer;
      window.inheritedShadowLink = inherited;
      root.appendChild(inheritedContainer);
      const plain = document.createElement('a');
      plain.href = '#';
      plain.textContent = 'plain';
      window.plainShadowLink = plain;
      root.appendChild(plain);
      editable.focus();
      return true;
    })()`);
    const editableLinkMessageIndex = observedMessages.length;
    key(content, 'n');
    await assertRootKeyRefused(editableLinkMessageIndex, 'The contenteditable shadow-link key');
    assert.equal(content.getURL(), `${origin}/explore`, 'n navigated away from a contenteditable link.');

    await content.executeJavaScript('window.inheritedShadowLink.focus(); true');
    assert.equal(
      await content.executeJavaScript('window.inheritedShadowLink.getRootNode().activeElement === window.inheritedShadowLink'),
      true,
    );
    const inheritedLinkMessageIndex = observedMessages.length;
    key(content, 'n');
    await assertRootKeyRefused(inheritedLinkMessageIndex, 'The inherited contenteditable shadow-link key');
    assert.equal(content.getURL(), `${origin}/explore`, 'n navigated away from an inherited contenteditable link.');
    assert.equal(await content.executeJavaScript('window.inheritedShadowLink.isContentEditable'), true);

    await content.executeJavaScript('window.plainShadowLink.focus(); true');
    key(content, 'n');
    await waitFor(() => content.getURL() === noteUrl && !content.isLoading(), 'a plain link blocked the Note composer.');

    await content.loadURL(`${origin}/explore`);
    await waitFor(() => !content.isLoading(), 'The synthetic-event fixture did not load.');
    await content.executeJavaScript(`
      document.getElementById('plain-button').dispatchEvent(new KeyboardEvent('keydown', { key: 'n', bubbles: true }));
      true;
    `);
    await new Promise((resolve) => setTimeout(resolve, 250));
    assert.equal(content.getURL(), `${origin}/explore`, 'a synthetic key event opened a new draft.');

    await content.loadURL(`${origin}/explore`);
    await waitFor(() => !content.isLoading(), 'The spoof fixture did not load.');
    await content.executeJavaScript(`(() => {
      document.getElementById('plain-input').focus();
      Object.defineProperty(document, 'activeElement', {
        configurable: true,
        get: () => document.createElement('button'),
      });
      return true;
    })()`);
    key(content, 'n');
    await new Promise((resolve) => setTimeout(resolve, 250));
    assert.equal(content.getURL(), `${origin}/explore`, 'page-controlled DOM focus evidence authorized a typing key.');

    await content.executeJavaScript(`(() => {
      const input = document.createElement('input');
      document.body.attachShadow({ mode: 'closed' }).appendChild(input);
      window.focusChangeInput = input;
      input.focus();
      return true;
    })()`);
    const focusChangeDelay = delayNativeFocus(content, 200);
    const focusChangeMessageIndex = observedMessages.length;
    key(content, 'n');
    await focusChangeDelay.entered;
    await content.executeJavaScript(`
      window.focusChangeInput.blur();
      document.activeElement.blur();
      true;
    `);
    focusChangeDelay.restore();
    await assertRootKeyRefused(focusChangeMessageIndex, 'The focus-change key');
    assert.equal(content.getURL(), `${origin}/explore`, 'an editor key was authorized after its focus changed.');

    const slowLoad = content.loadURL(`${origin}/slow`);
    await waitFor(() => content.isLoading(), 'The slow navigation did not start.');
    key(content, 'g');
    key(content, 'e');
    await slowLoad;
    await new Promise((resolve) => setTimeout(resolve, 250));
    assert.equal(content.getURL(), `${origin}/slow`, 'a key received during navigation opened a second navigation.');

    const popupLoad = content.loadURL(`${origin}/popup`);
    await waitFor(() => content.isLoading(), 'The popup fixture navigation did not start.');
    const toolbar = webContents.getAllWebContents().find((contents) => {
      return !contents.isDestroyed() && contents.getURL() === 'stackline://toolbar/index.html';
    });
    await waitFor(async () => {
      const status = await toolbar.executeJavaScript("document.getElementById('status').textContent");
      return status === 'Blocked an unsafe or unsupported link.';
    }, 'The popup error did not appear during loading.');
    assert.equal(content.isLoading(), true);
    key(content, 'g');
    key(content, 'e');
    await popupLoad;
    await new Promise((resolve) => setTimeout(resolve, 250));
    assert.equal(content.getURL(), `${origin}/popup`, 'a blocked popup error cleared the loading gate.');

    const slowInPageNavigated = new Promise((resolve) => {
      const listener = (event, url, isMainFrame) => {
        if (!isMainFrame) return;
        content.off('did-navigate-in-page', listener);
        resolve();
      };
      content.on('did-navigate-in-page', listener);
    });
    const slowInPageLoad = content.loadURL(`${origin}/slow-in-page`);
    await slowInPageNavigated;
    assert.equal(content.isLoadingMainFrame(), true);
    key(content, 'n');
    await slowInPageLoad;
    await waitFor(() => !content.isLoading(), 'The slow in-page navigation did not finish loading.');
    assert.notEqual(
      await toolbar.executeJavaScript("document.getElementById('status').textContent"),
      'Substack returned an HTTP error. Try reloading.',
    );
    let slowInPageDialogs = 0;
    const originalSlowInPageDialog = dialog.showMessageBox;
    dialog.showMessageBox = async () => {
      slowInPageDialogs += 1;
      return { response: 0 };
    };
    key(content, '?');
    await waitFor(() => slowInPageDialogs === 1, 'in-page navigation cleared an ongoing document load.');
    dialog.showMessageBox = originalSlowInPageDialog;
    assert.equal(content.getURL(), `${origin}/slow-in-page`);

    await content.loadURL(`${origin}/explore`);
    await waitFor(() => !content.isLoading(), 'The pre-cancellation fixture did not load.');
    const originalUrl = content.getURL();
    const canceledInputDelay = delayNativeFocus(content, 2100);
    key(content, 'g');
    await canceledInputDelay.entered;
    canceledInputDelay.restore();
    const loadingStarted = new Promise((resolve) => {
      const listener = () => {
        content.off('did-start-loading', listener);
        resolve();
      };
      content.on('did-start-loading', listener);
    });
    await content.executeJavaScript("document.getElementById('plain-button').focus(); true");
    const canceledLoad = content.loadURL(`${origin}/slow`);
    await loadingStarted;
    const canceledNativeMessageIndex = observedMessages.length;
    key(content, 'n');
    await new Promise((resolve) => setTimeout(resolve, 250));
    assert.equal(content.isLoading(), true);
    content.stop();
    await assert.rejects(canceledLoad, /ERR_FAILED \(-2\)/);
    await waitFor(() => !content.isLoading(), 'The canceled navigation did not settle.');
    assert.equal(content.getURL(), originalUrl);
    assert.match(await content.executeJavaScript("document.querySelector('main').textContent"), /Local startup fixture/);
    await waitFor(
      () => observedMessages.slice(canceledNativeMessageIndex).some((message) => message.target === 'native'),
      'The key captured during cancellation was not released.',
    );
    let canceledDialogs = 0;
    const originalCanceledDialog = dialog.showMessageBox;
    dialog.showMessageBox = async () => {
      canceledDialogs += 1;
      return { response: 0 };
    };
    key(content, '?');
    await waitFor(() => canceledDialogs === 1, 'a key captured during a canceled load navigated.');
    dialog.showMessageBox = originalCanceledDialog;
    assert.equal(content.getURL(), originalUrl);
    key(content, 'n');
    await waitFor(() => content.getURL() === noteUrl && !content.isLoading(), 'a fresh key failed after cancellation.');
    key(content, 'g');
    key(content, 'h');
    await waitFor(() => content.getURL() === `${origin}/`, 'canceled navigation disabled a fresh shortcut.');

    await waitFor(() => !content.isLoading(), 'Home did not finish loading.');
    assert.equal(await toolbar.executeJavaScript("document.getElementById('version').textContent"), app.getVersion());
    await toolbar.executeJavaScript("document.querySelector('[data-action=dashboard]').click(); true");
    await waitFor(() => content.getURL() === `${origin}/publish` && !content.isLoading(), 'the Dashboard button did not open the dashboard.');

    for (const [theme, background] of [['dark', 'rgb(31, 31, 29)'], ['light', 'rgb(244, 241, 237)']]) {
      nativeTheme.themeSource = theme;
      await waitFor(
        async () => await toolbar.executeJavaScript('getComputedStyle(document.documentElement).backgroundColor') === background,
        `the toolbar did not follow the ${theme} system theme.`,
      );
    }

    await waitFor(() => observedMessages.some((message) => message.target === 'editable'), 'No editable key messages were observed.');
    for (const message of observedMessages) {
      if (message.type === 'inspect-root') {
        assert.deepEqual(Object.keys(message).sort(), ['contextId', 'receivedAt', 'requestId', 'revision', 'type']);
        continue;
      }
      if (message.type !== 'key') continue;
      if (message.target === 'editable') assert.equal(message.input.key, '', 'editable input leaked a key value');
    }
    await waitFor(() => observedMessages.some((message) => message.input?.key === 'g'), 'No navigation key messages were observed.');

    console.log('Shortcut smoke passed: editing variants, draft routing, key timing, and navigation races.');
    app.exit(0);
  } catch (error) {
    console.error(error.stack || error.message);
    app.exit(1);
  }
}

async function runParent() {
  const server = createSubstackFixtureServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  let profileDirectory = null;
  let timeout = null;

  try {
    const isolated = createIsolatedSmokeEnvironment();
    const { env } = isolated;
    profileDirectory = isolated.profileDirectory;
    env.STACKLINE_SMOKE_URL = `http://127.0.0.1:${port}/`;
    env.STACKLINE_SHORTCUT_SMOKE_CHILD = '1';

    const electronPath = require('electron');
    const hasDisplay = Boolean(env.DISPLAY || env.WAYLAND_DISPLAY);
    const command = hasDisplay ? electronPath : 'xvfb-run';
    const args = hasDisplay ? [__filename] : ['-a', electronPath, __filename];
    const child = spawn(command, args, {
      cwd: root,
      detached: true,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout.on('data', (chunk) => { output = `${output}${chunk}`.slice(-32768); });
    child.stderr.on('data', (chunk) => { output = `${output}${chunk}`.slice(-32768); });

    timeout = setTimeout(() => {
      if (child.exitCode === null && child.signalCode === null) {
        try { process.kill(-child.pid, 'SIGKILL'); } catch { /* The child already exited. */ }
      }
    }, 30000);

    const { code, signal } = await new Promise((resolve) => {
      child.on('error', (error) => resolve({ code: 1, signal: error.message }));
      child.on('close', (codeValue, signalValue) => resolve({ code: codeValue, signal: signalValue }));
    });
    if (code !== 0 || signal !== null) {
      console.error(output);
      throw new Error(`Shortcut smoke failed (code ${code}, signal ${signal}).`);
    }
    process.stdout.write(output);
  } finally {
    if (timeout !== null) clearTimeout(timeout);
    await new Promise((resolve) => server.close(resolve));
    if (profileDirectory !== null) cleanupSmokeProfile(profileDirectory);
  }
}

if (process.env.STACKLINE_SHORTCUT_SMOKE_CHILD === '1') {
  runElectronSmoke().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
} else {
  runParent().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
