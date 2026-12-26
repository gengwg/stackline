# X-style shortcuts design

Date: 2026-12-13
Status: accepted for autonomous implementation

## Intent

Make Stackline faster to drive from the keyboard using X's familiar `n`, `g`-then-key, and `?` pattern, without turning it into a Substack client or automating account actions.

## Goals

- `n` opens Substack's Note composer (`/?action=compose`).
- `g p` opens a new article draft for a locally remembered default publication.
- `g d` opens that publication's dashboard.
- `g h`, `g e`, `g b`, and `g a` open Home, Explore, Saved, and Activity.
- `?` opens a native shortcut guide; `Ctrl+,` remembers the current publication as the default.
- Letter shortcuts leave text entry untouched and time out incomplete `g` sequences.

## Non-goals and anti-goals

- No publishing, liking, replying, restacking, feed scrolling, or `j`/`k` post selection.
- No Substack preload, private API, cookie access, page scraping, or new dependency.
- A shortcut must not navigate away from an editor or other editable field.

## Approaches

1. **Sandboxed key/focus preload with native focus corroboration, selected.** A narrow isolated preload reports trusted key events, target classifications, and focus revisions at key arrival; synthetic events are ignored. Editable-target keys are redacted before IPC. Body/root keys stay in the preload while a redacted inspection request asks the main process to corroborate focus with native Chromium accessibility and DOM metadata. Focus revisions, requests, and approvals carry a document-scoped ID; retired contexts cannot update current focus. Requests and approvals also carry a high-resolution arrival timestamp and expire at the arrival deadline. The main process compares arrival time with the latest reset, so stale responses cannot settle keys in a later document, queued keys cannot be revalidated by navigation, and late approvals cannot accumulate after timeout. Native focus commands share a monotonic deadline and fail closed on stalls, keeping the serial queue bounded. Main-frame load start/stop timestamps reject delayed input captured during navigation, including same-document start/commit and canceled loads; in-page events do not end an ongoing full load, and subframe activity does not alter the shortcut loading gate. Only approved non-editable root keys cross IPC; refused or timed-out keys forward blank input to reset pending prefixes. The main process validates the sender main frame and schema, rejects keys during navigation, and revalidates the revision before dispatch. Only top-level document replacement resets the revision; same-document navigation preserves it and cancels pending prefixes.
2. **Main-process-only focus queries.** Rejected: page-world observations are spoofable, and asynchronous sampling cannot bind a key to its arrival-time focus context.
3. **Substack DOM automation.** Rejected: brittle selectors and upstream coupling, with greater risk to drafts and account actions.

## Publication selection

Open a publication and press `Ctrl+,` (or use the application menu) to store only its validated HTTPS origin in `stackline-settings.json` under Electron's user-data directory. Atomic replacement preserves the previous setting if an update fails. Author shortcuts use that origin. If none is stored, the first successfully loaded `/publish` page sets it; Substack redirects visitors without access to a login page. An existing choice is never replaced this way. Until then, the shortcuts explain how to set it and do not navigate.

Only single-label `*.substack.com` publication origins are accepted, excluding reserved application hosts. Existing custom-domain behavior is unchanged.

## Keys and safety

The recognized actions are `n`, `g h`, `g e`, `g b`, `g a`, `g d`, `g p`, and `?`. Existing browser shortcuts remain. A `g` prefix expires after one second and is reset by unrelated or modified keys, navigation, blur, and close. Modified letter shortcuts are ignored; `Shift+?` is the expected help sequence.

The focus check treats text fields, contenteditable regions, nested shadow-root editors, and child frames as editable. Body-level focus uses transient Chromium accessibility and DOM metadata so closed-shadow editors on `document.body` are distinguished from ordinary body focus. The accessibility `editable` property covers inherited contenteditable state and editable ARIA roles. Accessibility data is discarded, and key values from editable targets are redacted before IPC. Each key carries its arrival-time focus revision; later focus changes or navigation invalidate it, and a synchronous revision reply is required before dispatch. Key handling is serialized so `g` and its second key cannot be reordered by asynchronous checks.

## Verification

Pure tests cover key matching, modifiers, sequence expiry, publication validation, malformed settings, and fail-closed focus checks. A real Electron smoke test covers navigation, editable-field suppression, new-draft routing, DOM-spoofed focus, focus changes during native checks, keys received during navigation, canceled-navigation recovery, and key-value redaction. The existing unit and startup suites, packaging checks, and final diff review close the remaining loops.
