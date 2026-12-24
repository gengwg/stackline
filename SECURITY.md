# Security policy

## Report a vulnerability

Use the repository's GitHub private vulnerability reporting feature once the project is published. Do not open a public issue for an exploitable vulnerability. Include the affected version, reproduction steps, impact, and a minimal proof of concept. Do not include real credentials, session cookies, subscriber data, or private posts.

## Scope

Security issues in Stackline's main process, preload bridge, navigation policy, permission handling, packaging, and release automation are in scope. Vulnerabilities in Substack itself should be reported through Substack's official vulnerability policy. Electron and other dependency advisories are tracked through npm audit and dependency updates.

## Trust boundaries

1. **Substack remote content to Electron.** The content view is sandboxed, context-isolated, and has no Node integration, developer tools, or `<webview>` support. A narrow preload reports trusted key events, focus revisions, and editable-target classifications; synthetic keyboard events are ignored. Editable-target keys are redacted before IPC. Ambiguous root keys remain in the isolated preload while the main process checks native Chromium accessibility and DOM metadata within the arrival deadline, failing closed on stalled commands. The accessibility `editable` property covers inherited contenteditable state and editable ARIA roles. Focus revisions, redacted inspection requests, and approvals are bound to a document-scoped context ID, arrival timestamp, and expiration; retired document contexts cannot update current focus. Approval receipt rechecks the deadline. Main-frame load start/stop intervals reject delayed input captured during navigation, including same-document start/commit and canceled loads; in-page events do not end an ongoing full load, and subframe activity does not alter the shortcut loading gate. Refused or timed-out keys forward only blank input. The main process accepts only the exact content `WebContents` main frame, validates message schemas and focus revisions, and rejects keys during navigation. Remote pages cannot supply expressions, actions, or debugger clients through this path.
2. **Remote content to the operating system.** Only valid default-port HTTPS URLs can open in the system browser. Other schemes and credential-bearing URLs are blocked. URLs are passed directly to Electron's `shell.openExternal`, never to a command shell.
3. **Remote content to browser permissions.** Permissions are denied by default. Only notifications requested by an HTTPS Substack origin are allowed.
4. **Local toolbar to main process.** IPC requires the exact toolbar `WebContents` and `stackline://toolbar/index.html` sender URL. Only five navigation actions are accepted.
5. **Dependencies to packages.** Dependencies are exactly pinned through `package-lock.json`. Lifecycle scripts are disabled; only Electron's reviewed binary installer is run explicitly. Packaged builds use Electron security fuses and only load application code from `app.asar`. Embedded ASAR integrity validation is available on macOS and Windows, not Linux; Linux releases include SHA-256 checksums.

## Credentials and personal data

Stackline has no account backend, analytics, crash reporting, or telemetry. It does not inspect cookies, passwords, or subscriber data. Shortcut IPC contains key and focus metadata, not post text; key values from editable targets are redacted before IPC. Transient accessibility data is discarded without logging or persistence. Chromium stores the session in the local `persist:substack` partition. Packaged builds enable Chromium cookie encryption; protection depends on the user's desktop keyring and operating-system account.

The optional default-publication setting stores only a validated HTTPS publication origin in `stackline-settings.json` under Electron's user-data directory. Updates replace the file atomically. It contains no cookies, draft paths, or account identifiers.

Do not paste cookies into issues or support requests. A Substack session cookie grants account access and must be treated like a password.

## Release automation

Stable `vX.Y.Z` tags are the release source of truth. The release workflow applies the tag version only in its CI workspace and never commits it back to `main`. The publish job runs only after the complete reusable CI workflow succeeds, receives the sole `contents: write` permission, downloads the verified job's immutable artifact ID, requires exact tag-versioned filenames and `SHA256SUMS`, and uploads only the tag's AppImage, Debian package, and checksum manifest. A rerun replaces those assets without replacing the release body.

## Release checklist

- `npm test`
- `npm run test:smoke`
- `npm run test:smoke:shortcuts`
- `npm run dist`
- `npm run test:package`
- `npm run test:installed`
- `npm audit`
- `npm run test:signatures`
- Review dependency and lockfile changes, including install-script changes.
- Check the final file set for credentials, private information, full URLs containing sensitive query data, and unexpected binaries.
- Never fix a Chromium sandbox failure by shipping `--no-sandbox`. CI uses a root-owned 4755 `chrome-sandbox` helper for development and packaged binaries on hosts that cannot use the user-namespace path. electron-builder's AppImage launcher adds the switch by itself where user namespaces are blocked; the app exits when it sees it.

Ubuntu 24.04 and newer may use the installed AppArmor profile. The clean-container test cannot exercise the host's AppArmor policy or a direct FUSE-mounted AppImage launch; it tests the AppImage's supported extract-and-run mode. Verify both host-specific paths on a real supported desktop before a stable release.

## Dependency decisions

Reviewed 2026-12-06 and 2026-12-08:

- The `tar` override is pinned to 8.1.3 to remove a high-severity advisory. electron-builder declares a 7.x range, but Stackline's packaging path uses the promise-based `create`/`extract` APIs retained by 8.x. AppImage/deb builds, artifact tests, packaged startup, and clean installation are the compatibility checks. Remove the override when upstream supports a fixed release.
- `tiny-async-pool` is pinned to `semver` 5.7.2 to avoid stale or incomplete attestation metadata for 5.7.3. No `@electron/get` override remains, so `global-agent` keeps its required `semver` 7.x range. This is a registry-metadata remediation, not an audit-signature exception.
- Remaining moderate `glob`/`minimatch` advisories are confined to electron-builder's development and packaging dependencies, which are not shipped in `app.asar`. Stackline gives them controlled paths and patterns, not remote input. Do not use the suggested forced downgrade of electron-builder; review these advisories again with every builder update.
- npm registry signatures are checked in CI. The only accepted error is the npm registry key `SHA256:jl3bwswu80PjjokCgh0o2w5c2U4LhQAE57gj9cz1kzA` expiring at `2025-01-29T00:00:00.000Z`, and only for package names and versions present in the lockfile. Any other signature error fails the check. Lockfile integrity hashes remain enforced.
- Explicit network/fetch failures are retried up to three attempts with bounded backoff. Malformed responses and persistent fetch failures still fail closed, and signature errors or signal terminations are never retried. A malformed plain-text `OK` attestation response is independently fetched with `Cache-Control: no-cache` and a unique cache-busting query, then accepted only when its JSON contains non-empty attestation bundles.
- Linux packages are not code-signed. `SHA256SUMS` detects corruption but authenticates downloads only when the manifest itself comes from the trusted release location.
