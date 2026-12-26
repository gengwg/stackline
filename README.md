# Stackline

Stackline is an independent, open-source Linux desktop shell for [Substack](https://substack.com). It keeps the official web application in a dedicated window and adds navigation controls, a persistent browser session, keyboard shortcuts, and a system tray icon.

Maintained by [Weigang Geng](https://substack.com/@gengwg).

Stackline is not affiliated with or endorsed by Substack. It does not use private APIs, scrape posts, collect telemetry, or read your cookies.

## Screenshots

![Stackline displaying the Substack home page with its desktop navigation toolbar](docs/images/stackline-home.png)

## Features

- Official Substack web app in a dedicated window.
- Back, forward, reload, home, and open-in-browser controls.
- Persistent login through Electron's Chromium profile.
- Application menu and system tray integration.
- Sandboxed remote content and deny-by-default browser permissions.
- AppImage and Debian packages.

## Install

Download the AppImage or Debian package from the [latest release](https://github.com/gengwg/stackline/releases/latest). Place `SHA256SUMS` in the same directory and verify the download:

```bash
sha256sum -c SHA256SUMS
```

Packages are not currently code-signed. The checksum file detects corruption and is meaningful only when obtained from the trusted release location.

### AppImage

Ubuntu 24.04 and later block Chromium's sandbox for AppImages, and Stackline does not run without it: use the Debian package there. The AppImage runtime requires FUSE 2. On Debian or Ubuntu:

```bash
sudo apt install libfuse2
chmod +x stackline-*-x86_64.AppImage
./stackline-*-x86_64.AppImage
```

If your environment has `libfuse2` but does not expose `/dev/fuse`, use `./stackline-*-x86_64.AppImage --appimage-extract-and-run`.

### Debian, Ubuntu, and compatible distributions

```bash
sudo apt install /absolute/path/to/stackline_<version>_amd64.deb
stackline
```

## Sign in

![The Substack sign-in dialog inside Stackline, including the password sign-in option](docs/images/stackline-sign-in.png)

Use **Sign in with password** on Substack's sign-in page. Stackline does not implement a separate login form and never sees your credentials.

Google OAuth may reject embedded browser contexts. Email magic links and new-device confirmation links may open in your default browser, which has a separate session. Use the confirmation link's option to open in the current app when Substack offers one; otherwise use password login. This account-dependent flow still needs validation by real users.

Stackline stores its Chromium profile under the normal Electron user-data directory for your account. Cookie encryption is enabled in packaged builds and depends on an available desktop keyring. Logging out of Substack or removing the Stackline profile removes access from the app.

## Shortcuts

| Action | Shortcut |
|---|---|
| New note | n |
| New post for default publication | g then p |
| Default publication dashboard | g then d |
| Home | g then h |
| Explore | g then e |
| Saved | g then b |
| Activity | g then a |
| Show keyboard shortcut guide | ? |
| Use current publication as default | Ctrl+, |
| Back | Alt+Left |
| Forward | Alt+Right |
| Reload | Ctrl+R |
| Home (browser-style alternative) | Alt+Home |
| Open current page in browser | Ctrl+O |
| Fullscreen | F11 |
| Show menu bar | Alt |

`g p` and `g d` use your default publication. Stackline remembers the first publication whose dashboard you open. To choose a different one, open it (`https://your-publication.substack.com`) and press `Ctrl+,`, or use **Stackline > Use Current Publication as Default**. Stackline stores only the publication origin in `stackline-settings.json` under Electron's user-data directory. It does not store draft paths or account data there.

Complete `g` sequences within one second. Letter shortcuts pause while an input, editable region, or child frame has focus, so they will not interrupt writing. Modified keys and Substack's own editor shortcuts are unchanged.

## Limitations

- An internet connection is required; Stackline is not an offline reader.
- Publication sites on custom domains open in your default browser.
- Camera, microphone, location, clipboard-read, screen capture, and other privileged browser permissions are denied. Notifications are allowed only for Substack origins.
- There are no private API integrations, unread badges, account switching, advertisements, analytics, or automatic updates.
- Substack can change its web application at any time. Stackline's security boundaries are independent of that UI, but upstream compatibility can still change.

## Build from source

Requirements: Linux, Node.js 22.12 or newer, npm, and a graphical session. `xvfb-run` is used automatically for the smoke test when no display is available.

```bash
npm ci
node node_modules/electron/install.js
npm start
```

Dependency lifecycle scripts are disabled in `.npmrc`. The explicit `install.js` command downloads Electron's binary and verifies it against the checksums shipped in the Electron package. No other dependency install script is approved.

### Chromium sandbox setup on affected hosts

Electron first tries user namespaces. Check whether they work on your host:

```bash
unshare --user --map-root-user true
```

If that command fails and Electron exits with `SIGTRAP` or says `chrome-sandbox` must be owned by root with mode 4755, explicitly configure the downloaded helper after reviewing these commands:

```bash
sudo chown root:root node_modules/electron/dist/chrome-sandbox
sudo chmod 4755 node_modules/electron/dist/chrome-sandbox
```

After `npm run dist`, first verify the artifact metadata, then configure the packaged helper and run its smoke test separately:

```bash
npm run test:artifacts
sudo chown root:root dist/linux-unpacked/chrome-sandbox
sudo chmod 4755 dist/linux-unpacked/chrome-sandbox
node scripts/smoke.cjs dist/linux-unpacked/stackline
```

`npm run test:package` and `npm run verify` combine these checks and expect the default user-namespace mode, so use the split commands above on SUID-only hosts. These steps are never run implicitly by the project. Do not use `--no-sandbox` to bypass the failure. Installed Debian packages select the correct mode in their post-install script.

With Docker available, you can instead run the development and packaged startup checks in the same controlled Ubuntu 24.04 environment used by CI:

```bash
npm run test:container
npm run test:container:shortcuts
npm run test:artifacts
npm run test:container:packaged
```

The container tests use the capabilities Chromium needs for its sandbox. They do not use `--no-sandbox` or change host-level helper ownership. Startup checks load a local fixture by default, so they do not depend on live Substack availability; normal application use still defaults to `https://substack.com/`.

## Verify and package

```bash
npm test
npm run test:smoke
npm run test:smoke:shortcuts
npm run dist
npm run test:package
npm audit
npm run test:signatures
```

`npm run verify` runs unit, application smoke, and package tests. Build packages with `npm run dist` before running it. Package artifacts are written to `dist/`.

For clean Debian-package and AppImage extract-and-run checks on Ubuntu 24.04, Docker must be available:

```bash
npm run test:installed
```

The container test installs the package, creates an unprivileged user, and launches with the container capabilities Chromium needs. It never passes `--no-sandbox`.

## Security

The local toolbar and remote Substack view are separate `WebContentsView` instances. Remote content has no Node.js integration, developer tools, or custom protocol access. A narrow sandboxed preload reports only trusted key events, focus revisions, and editable-target classifications through a validated IPC channel. Synthetic keyboard events are ignored, and key values from editable targets are redacted before IPC. The main process checks the sender, navigation state, and focus revision again before dispatch. Native Chromium accessibility and DOM metadata handle closed-shadow editors without evaluating page-supplied JavaScript. Transient accessibility data is discarded. External links use HTTPS and open in the system browser.

See [SECURITY.md](SECURITY.md) for the threat model, data handling, and vulnerability reporting.

## Contribute

See [CONTRIBUTING.md](CONTRIBUTING.md). Keep changes small, preserve the security boundaries, and run the full verification commands.

## License

[MIT](LICENSE). Stackline's name and icon are original project assets. Substack and its logos belong to their respective owner; see [NOTICE](NOTICE).
