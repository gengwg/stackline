# Stackline Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build and verify an open-source Linux desktop shell for the official Substack web application.

**Architecture:** Electron `BaseWindow` with separate local-toolbar and remote-content `WebContentsView` instances. Pure policy modules centralize URL, IPC-action, permission, and layout decisions; the main process applies them. Electron-builder produces AppImage and Debian packages with security fuses.

**Tech Stack:** Node.js 22, Electron 45.6.1, electron-builder 26.18.0, CommonJS, `node:test`, npm lockfile.

**Spec:** `docs/superpowers/specs/2026-12-06-stackline-design.md`

## Global Constraints

- Official Substack web content only; no private APIs, scraping, cookie access, telemetry, or auto-updates.
- No production code without a failing behavioral test first, except configuration and generated packaging metadata.
- Remote content is sandboxed with no Node integration, preload, or developer tools.
- Only default-port HTTPS URLs are eligible; app origins are exactly `substack.com` or its subdomains.
- Do not disable the Chromium sandbox to make tests pass.
- Do not commit or push without an explicit Git request from the user.

## Review Focus

- URL parser confusion and subdomain lookalikes: Task 1 tests evil suffixes, credentials, non-default ports, HTTP, malformed values, and non-HTTP schemes.
- Untrusted IPC senders or actions: Task 1 tests exact toolbar URL matching and rejects arbitrary actions.
- Permission escalation: Task 1 tests notification-only access for Substack and denial for other origins/features.
- Remote startup regressions: Task 2 launches Electron and requires both window-ready and content-loaded markers.
- Broken installed packages: Task 4 inspects Debian contents and launches the installed app in a clean Ubuntu 24.04 container without `--no-sandbox`.

---

### Task 1: Security and navigation policies

**Files:**
- Create: `package.json`, `.npmrc`, `src/main/security-policy.js`, `src/main/layout.js`
- Test: `test/security-policy.test.js`, `test/layout.test.js`

**Interfaces:**
- Produces: `classifyUrl(value) -> 'app' | 'external' | 'blocked'`
- Produces: `isPermissionAllowed(permission, requestingUrl) -> boolean`
- Produces: `isNavigationAction(value) -> boolean`
- Produces: `isTrustedToolbarUrl(value, expectedUrl) -> boolean`
- Produces: `calculateViewBounds(width, height, toolbarHeight) -> { toolbar, content }`

- [ ] Write failing tests for valid Substack URLs, external HTTPS, blocked schemes/hosts/ports/credentials, notification permissions, exact sender URLs, action allowlisting, and resized view bounds.
- [ ] Run `node --test test/security-policy.test.js test/layout.test.js`; expect module-not-found failures.
- [ ] Implement the pure policy functions with URL parsing and explicit allowlists.
- [ ] Re-run the two test files; expect all tests to pass.

### Task 2: Electron application shell

**Files:**
- Create: `src/main/main.js`, `src/main/window.js`, `src/preload/toolbar.js`, `src/renderer/index.html`, `src/renderer/toolbar.js`, `src/renderer/style.css`, `assets/icon.svg`, `assets/icon.png`
- Test: `test/smoke.test.cjs`, `scripts/smoke.cjs`

**Interfaces:**
- Consumes: all Task 1 policy functions.
- Produces: startup markers `stackline:window-ready` and `stackline:content-loaded:<hostname>` on stdout.
- Produces: IPC channels `stackline:navigate` and `stackline:navigation-state`.

- [ ] Write a smoke test that spawns Electron and fails if both startup markers do not arrive before timeout.
- [ ] Run the smoke test; expect failure because the application entry point does not exist.
- [ ] Install locked dependencies with scripts disabled, inspect Electron's install entry point, and explicitly bootstrap only its binary download.
- [ ] Implement the window, validated IPC, toolbar, remote-view navigation, permission handlers, menus, and tray with original artwork.
- [ ] Run unit tests and the smoke test; expect all tests to pass without sandbox-disabling flags.

### Task 3: Public-release documentation and automation

**Files:**
- Create: `README.md`, `LICENSE`, `NOTICE`, `SECURITY.md`, `CONTRIBUTING.md`, `.gitignore`, `.github/workflows/ci.yml`
- Modify: `package.json`

**Interfaces:**
- Produces: `npm test`, `npm run test:smoke`, `npm run dist`, and `npm run verify` commands.

- [ ] Document the failing release checks expected for dependency audits and package verification.
- [ ] Add exact dependency pins, lockfile, script policy, license, trademark distinction, usage/build instructions, and security documentation.
- [ ] Add CI that installs from the lockfile, bootstraps only Electron, runs tests/audits, and builds Linux artifacts using pinned actions.
- [ ] Run `npm audit`, `npm audit signatures`, and `npm run verify`; inspect and address failures rather than forcing dependency upgrades.

### Task 4: Linux packages and final verification

**Files:**
- Create: `electron-builder.yml`, `scripts/verify-package.cjs`, `test/package.test.cjs`

**Interfaces:**
- Produces: `dist/stackline-0.1.0-x86_64.AppImage` and `dist/stackline_0.1.0_amd64.deb`.

- [ ] Write package tests requiring AppImage/deb artifacts, an embedded application archive, sandbox helper permissions, and the AppArmor profile.
- [ ] Run package tests before building; expect missing-artifact failure.
- [ ] Add electron-builder configuration with a slug install path, Linux dependencies, ASAR integrity, cookie encryption, and disabled Node/debug fuses.
- [ ] Build both packages and run the package tests; expect success.
- [ ] Install the Debian package in a clean Ubuntu 24.04 container and launch as an unprivileged user with the container capabilities required by Chromium; require startup markers and never use `--no-sandbox`.
- [ ] Run the complete unit, smoke, audit, and package verification commands, review the final file set for secrets/private information, and obtain an independent code review.
