# Stackline design

Date: 2026-12-06
Status: accepted for autonomous implementation

## Intent

Stackline is an independent, open-source Linux desktop shell for Substack. It provides a dedicated window, persistent login, basic navigation, a tray icon, and safe external-link handling without copying or reverse-engineering Substack.

## Goals

- Load the official Substack web application in a dedicated desktop window.
- Keep the familiar Substack reading and account experience.
- Offer back, forward, reload, home, and open-in-browser actions.
- Persist the session through Chromium's normal profile storage.
- Build AppImage and Debian packages with a reproducible lockfile.
- Publish under MIT with security, contribution, and build documentation.

## Non-goals

- No private or undocumented Substack API integration.
- No scraping, offline archive, feed reader, or Substack content copy.
- No cookie/password access, telemetry, advertisements, or remote configuration.
- No auto-update mechanism, custom protocol handler, or account switching.
- No promise that third-party OAuth or magic-link login works inside Electron.

## Anti-goals

A release fails if remote content receives Node.js privileges, arbitrary URLs can invoke local actions, privileged permissions are granted broadly, credentials appear in logs, security is disabled to fix startup, or the app is presented as an official Substack product.

## Approaches

1. **Electron shell, selected.** Chromium provides the best compatibility with Substack and one security model across Linux distributions. It costs a larger download and memory footprint.
2. **Tauri shell.** Smaller packages, but WebKitGTK varies by distribution and is more likely to break media or login compatibility.
3. **Native reader over private APIs.** Rejected: undocumented endpoints, credential exposure, upstream breakage, and Substack Terms of Use concerns.
4. **PWA instructions only.** Lowest maintenance but not the requested open-source application.

## Architecture

A `BaseWindow` owns two `WebContentsView` instances:

- The toolbar loads three exact local assets through the privileged `stackline://toolbar/` scheme with a restrictive CSP. A preload exposes only validated navigation actions and read-only navigation state.
- The content view loads `https://substack.com` with sandboxing, context isolation, no Node integration, and no developer tools. A narrow preload for keyboard shortcuts reports only key events, focus revisions, and editable-target classifications through validated IPC.
- The main process centralizes URL classification, navigation, permission policy, external-link opening, tray behavior, and application menus.

Only HTTPS `substack.com` and its subdomains remain inside the app. Other valid HTTPS links open in the system browser. Other schemes, credential-bearing URLs, non-default ports, and malformed URLs are blocked. Browser permissions are denied except notifications requested by the Substack application origin.

Electron stores cookies in its own `persist:substack` partition. Stackline never reads, writes, exports, or logs cookie values. Packaged builds enable cookie encryption and Electron security fuses. Embedded ASAR integrity validation is available only on macOS and Windows; Linux packages carry SHA-256 checksums.

## Causal map

Toolbar input -> preload bridge -> IPC sender and action validation -> existing content view navigation.

Content key/focus input -> isolated shortcut preload -> sender/schema/focus-revision validation -> native focus corroboration -> existing content view navigation.

Remote navigation/popup -> central URL classifier -> allow in app, open HTTPS externally, or block.

Substack permission request -> origin and permission allowlist -> notification only, otherwise deny.

Window resize -> shared layout function -> toolbar height stays fixed and content receives remaining bounds.

Package build -> locked dependencies and fuses -> AppImage/deb -> clean-install launch smoke test.

## Threat model

Assets are the Substack session, account actions, local files, and the user's operating-system account.

- Remote page to Electron: no Node integration, sandbox, no developer tools, no weakened web security. Shortcut IPC is limited to key/focus metadata, exact sender validation, fixed target classifications, and focus revisions; it cannot select arbitrary actions.
- Remote page to OS: HTTPS-only external opening; never execute URLs or pass them to a shell command.
- Remote page to privileged browser features: deny by default; allow notifications only for the trusted origin.
- Toolbar to main process: exact local sender URL and action allowlist.
- Dependency to release: exact pins, lockfile, install scripts disabled by default, explicit Electron binary bootstrap, registry audit, and Electron fuses.
- Logs and support output: no full URLs, cookies, query strings, page content, or account data.

## Assumptions and verification

- Password login works in current Electron Chromium. A real account is required to prove this; automated tests can only prove application and web-content startup.
- Substack does not require broad permissions for reading. The permission policy tests cover the intended deny behavior.
- The toolbar/content layout works on X11 and Wayland through Electron. A local graphical smoke test verifies the available display path.
- AppImage/deb dependencies cover Ubuntu 24.04 and compatible distributions. A clean Ubuntu 24.04 container checks installation and launch; AppArmor profile behavior still needs a real host check.

## Builder choices

Use CommonJS and Node's built-in test runner to avoid extra runtime dependencies. Keep product code small and policy modules pure. Use an original SVG/PNG icon and the neutral name Stackline. Do not commit or publish until the user explicitly requests that Git operation.
