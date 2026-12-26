'use strict';

const path = require('node:path');
const { app, dialog, Menu, nativeImage, protocol, shell, Tray } = require('electron');
const { createStacklineWindow, HOME_URL } = require('./window');
const { createPublicationStore } = require('./publication-store');
const { registerToolbarProtocol, registerToolbarSchemePrivileges } = require('./toolbar-protocol');

registerToolbarSchemePrivileges();

const SANDBOX_HELP = 'Chromium\'s sandbox is off, so web pages would run without isolation. '
  + 'This system blocks the sandbox for AppImages. Install the .deb package instead, which sets it up.';

let controller = null;
let tray = null;

function showWindow() {
  if (controller !== null) controller.show();
}

function buildApplicationMenu() {
  const template = [
    {
      label: 'Stackline',
      submenu: [
        { label: 'Show Stackline', click: showWindow },
        { label: 'Open in Browser', accelerator: 'CmdOrCtrl+O', click: () => controller?.navigate('open-external') },
        {
          label: 'Use Current Publication as Default',
          accelerator: 'CmdOrCtrl+,',
          click: () => controller?.setDefaultPublication(),
        },
        { type: 'separator' },
        { role: 'quit', label: 'Quit Stackline' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'Navigate',
      submenu: [
        { label: 'Back', accelerator: 'Alt+Left', click: () => controller?.navigate('back') },
        { label: 'Forward', accelerator: 'Alt+Right', click: () => controller?.navigate('forward') },
        { label: 'Reload', accelerator: 'CmdOrCtrl+R', click: () => controller?.navigate('reload') },
        { label: 'Home', accelerator: 'Alt+Home', click: () => controller?.navigate('home') },
        { type: 'separator' },
        { label: 'New Note (n)', click: () => controller?.navigate('new-note') },
        { label: 'New Post (g then p)', click: () => controller?.navigate('new-post') },
        { label: 'Publication Dashboard (g then d)', click: () => controller?.navigate('dashboard') },
        { type: 'separator' },
        {
          label: 'Fullscreen',
          accelerator: 'F11',
          click: () => {
            if (controller !== null) controller.window.setFullScreen(!controller.window.isFullScreen());
          },
        },
      ],
    },
    {
      label: 'Help',
      submenu: [
        { label: 'Keyboard Shortcuts (?)', click: () => controller?.showShortcuts() },
        {
          label: 'Substack Help',
          click: () => shell.openExternal('https://support.substack.com/hc/en-us').catch(() => {}),
        },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createTray() {
  try {
    const iconPath = path.join(__dirname, '..', '..', 'assets', 'icon.png');
    const icon = nativeImage.createFromPath(iconPath).resize({ width: 22, height: 22 });
    tray = new Tray(icon);
    tray.setToolTip('Stackline — independent Substack desktop shell');
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: 'Show Stackline', click: showWindow },
      { label: 'Open Substack Home', click: () => controller?.navigate('home') },
      { type: 'separator' },
      { label: 'Quit', click: () => app.quit() },
    ]));
    tray.on('click', () => {
      if (controller === null) return;
      if (controller.window.isVisible() && controller.window.isFocused()) {
        controller.window.hide();
      } else {
        showWindow();
      }
    });
  } catch {
    tray = null;
    console.log('stackline:tray-unavailable');
  }
}

// The AppImage launcher adds --no-sandbox by itself on hosts that restrict user
// namespaces, such as Ubuntu 24.04. This app shows remote pages, so do not run.
const sandboxDisabled = app.commandLine.hasSwitch('no-sandbox');
const hasSingleInstanceLock = !sandboxDisabled && app.requestSingleInstanceLock();
if (sandboxDisabled) {
  console.log('stackline:sandbox-disabled');
  app.whenReady().then(() => {
    dialog.showErrorBox('Stackline cannot start safely', SANDBOX_HELP);
    app.exit(1);
  });
} else if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', showWindow);

  app.whenReady().then(() => {
    // Only now: Electron installs its own handlers while it starts.
    for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) {
      process.on(signal, () => {
        // Logging out must not wait for a question about unsaved changes.
        controller?.window.destroy();
        app.quit();
      });
    }
    registerToolbarProtocol();
    const publicationStore = createPublicationStore(path.join(app.getPath('userData'), 'stackline-settings.json'));
    controller = createStacklineWindow({ publicationStore });
    buildApplicationMenu();
    createTray();
    controller.window.on('closed', () => {
      controller = null;
    });
  }).catch(() => {
    console.log('stackline:startup-failed');
    app.exit(1);
  });

  app.on('activate', showWindow);
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => {
    if (tray !== null) tray.destroy();
    tray = null;
  });
}

process.on('uncaughtException', () => {
  console.log('stackline:unexpected-main-error');
  app.exit(1);
});

module.exports = { HOME_URL };
