# X-style shortcuts design

Date: 2026-12-13
Status: accepted for autonomous implementation

## Intent

Make Stackline faster to drive from the keyboard using X's familiar `n`, `g`-then-key, and `?` pattern, without turning it into a Substack client or automating account actions.

## Goals

- `n` opens a new article draft for a locally remembered default publication.
- `g d` opens that publication's dashboard.
- `g h`, `g e`, `g b`, and `g a` open Home, Explore, Saved, and Activity.
- `?` opens a native shortcut guide; `Ctrl+,` remembers the current publication as the default.
- Letter shortcuts leave text entry untouched and time out incomplete `g` sequences.

## Non-goals and anti-goals

- No publishing, liking, replying, restacking, feed scrolling, or `j`/`k` post selection.
- No Substack preload, private API, cookie access, page scraping, or new dependency.
- A shortcut must not navigate away from an editor or other editable field.

## Approaches

1. **Main-process keys with a fixed read-only focus query, selected.** Electron owns key matching and navigation. A fixed `executeJavaScript` expression returns only whether focus is editable; failures count as editable. This preserves the existing privilege boundary without page modifications.
2. **Remote preload bridge.** Rejected: it adds a new remote-to-local IPC surface for behavior the main process can provide.
3. **Substack DOM automation.** Rejected: brittle selectors and upstream coupling, with greater risk to drafts and account actions.

## Publication selection

Open a publication and press `Ctrl+,` (or use the application menu) to store only its validated HTTPS origin in `stackline-settings.json` under Electron's user-data directory. Author shortcuts use that origin. If none is stored, they explain how to set it and do not navigate.

Only single-label `*.substack.com` publication origins are accepted, excluding reserved application hosts. Existing custom-domain behavior is unchanged.

## Keys and safety

The recognized actions are `n`, `g h`, `g e`, `g b`, `g a`, `g d`, and `?`. Existing browser shortcuts remain. A `g` prefix expires after one second and is reset by unrelated or modified keys, navigation, blur, and close. Modified letter shortcuts are ignored; `Shift+?` is the expected help sequence.

The focus check treats text fields, contenteditable regions, nested shadow-root editors, and child frames as editable. Body-level focus uses transient Chromium accessibility focus roles so closed-shadow editors on `document.body` are distinguished from ordinary body focus. The result is a boolean; accessibility data is discarded and no capability is exposed to the page. Key handling is serialized so `g` and its second key cannot be reordered by asynchronous checks.

## Verification

Pure tests cover key matching, modifiers, sequence expiry, publication validation, malformed settings, and fail-closed focus checks. A real Electron smoke test sends keys to a local fixture to prove navigation, editable-field suppression, and new-draft routing. The existing unit and startup suites, packaging checks, and final diff review close the remaining loops.
