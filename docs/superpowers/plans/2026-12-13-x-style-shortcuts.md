# X-style Shortcuts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add safe X-style compose, navigation, publication, and help shortcuts to Stackline.

**Architecture:** A pure main-process matcher recognizes keys while a fixed read-only focus query protects editing. A small filesystem store remembers one validated publication origin; the existing content view performs ordinary HTTPS navigation.

**Tech Stack:** Electron 45, CommonJS, Node.js built-in test runner, existing local smoke fixture.

**Spec:** `docs/superpowers/specs/2026-12-13-x-style-shortcuts-design.md`

## Global Constraints

- No new dependencies, remote preload, private APIs, page mutation, publishing, or feed actions.
- Do not weaken sandboxing, context isolation, URL validation, permission denial, or Electron fuses.
- Write failing behavioral tests before product code and keep policy modules pure.
- Do not commit or push; the repository owner did not request Git writes beyond the isolated branch created by the harness.

## Review Focus

- Text entry in inputs, contenteditable, shadow roots, or frames must never trigger navigation; test the guard and its failure path in Task 1 and the real input path in Task 3.
- Modified, repeated, composing, expired, or reordered `g` input must not dispatch an action; test matcher inputs and expiry in Task 1 and serialized handling in Task 3.
- Missing, malformed, or unsafe publication settings must not produce a navigation target; test real files and URL inputs in Task 2.
- A focus-query failure or navigation during an queued key check must fail closed; test rejection in Task 1 and generation invalidation in Task 3.
- Reader shortcuts must still work against the loopback smoke fixture without weakening production URL policy; test real Electron navigation in Task 3.

---

### Task 1: Shortcut matching and focus safety

**Files:**
- Create: `src/main/shortcuts.js`, `src/main/editable-target.js`
- Test: `test/shortcuts.test.js`, `test/editable-target.test.js`

**Interfaces:**
- Produces: `createShortcutMatcher() -> { match(input, now): string|null, reset(): void }`
- Produces: `requiresEditableCheck(input): boolean`
- Produces: `isEditableTarget(webContents): Promise<boolean>`

- [ ] **Step 1: Write failing matcher tests**

Assert `n -> new-post`, `? -> shortcuts`, and `g` followed within 1000 ms by `h/e/b/a/d -> home/explore/saved/activity/dashboard`. Assert unrelated keys reset the prefix, expiry at 1001 ms, and modified, repeated, composing, or key-up input dispatches nothing.

- [ ] **Step 2: Write failing editable-guard tests**

Use a fake `executeJavaScript` result to assert `true` and `false` are preserved and rejection returns `true`. Assert editable checks are required only for unmodified key-down candidates.

- [ ] **Step 3: Run the focused tests and verify RED**

Run: `node --test test/shortcuts.test.js test/editable-target.test.js`
Expected: FAIL because the modules do not exist.

- [ ] **Step 4: Implement the minimal matcher and guard**

Keep the `g` timestamp inside the matcher. The fixed focus expression checks nested `shadowRoot.activeElement`, text-entry elements, contenteditable ancestors, and frames; it returns only a boolean and treats execution failure as editable.

- [ ] **Step 5: Run the focused tests and verify GREEN**

Run: `node --test test/shortcuts.test.js test/editable-target.test.js`
Expected: PASS.

### Task 2: Default publication persistence

**Files:**
- Create: `src/main/publication-store.js`
- Test: `test/publication-store.test.js`

**Interfaces:**
- Produces: `normalizePublicationOrigin(value): string|null`
- Produces: `createPublicationStore(filePath): { get(): string|null, set(value): string }`

- [ ] **Step 1: Write failing URL and real-file tests**

Assert a publication URL becomes `https://name.substack.com`; reject credentials, HTTP, non-default ports, apex hosts, reserved hosts, extra subdomain levels, and non-Substack hosts. With a temporary directory, assert `set`/`get` round-trips only the origin and missing, malformed, or unsafe stored JSON returns `null`.

- [ ] **Step 2: Run the test and verify RED**

Run: `node --test test/publication-store.test.js`
Expected: FAIL because the module does not exist.

- [ ] **Step 3: Implement validation and the small JSON store**

Reuse the existing HTTPS parser where practical. Store only `{ publicationOrigin }`, with no current path, cookies, account data, or logging.

- [ ] **Step 4: Run the test and verify GREEN**

Run: `node --test test/publication-store.test.js`
Expected: PASS.

### Task 3: Window actions, application menus, and real key smoke

**Files:**
- Modify: `src/main/window.js`, `src/main/main.js`
- Modify: `scripts/local-substack-fixture.cjs`, `scripts/smoke.cjs` only if shared lifecycle helpers are needed
- Create: `scripts/smoke-shortcuts.cjs`
- Modify: `package.json`

**Interfaces:**
- Consumes: Task 1 matcher/guard and Task 2 store.
- Produces: `createStacklineWindow({ publicationStore })` with `navigate`, `setDefaultPublication`, and `showShortcuts` controller methods.

- [ ] **Step 1: Write the failing Electron smoke harness**

Use a local fixture containing a text input. Send real `webContents` input events to prove `g e` opens `/explore`, `n` in a focused input inserts text without navigation, and blurred `n` opens the fixture publication's `/publish/post`. Use a temporary injected store for the loopback origin.

- [ ] **Step 2: Run the smoke and verify RED**

Run: `node scripts/smoke-shortcuts.cjs`
Expected: FAIL because the shortcuts do not navigate.

- [ ] **Step 3: Wire serialized main-process key handling and navigation**

Reset matcher state on blur, navigation, and close; invalidate queued checks with a generation counter. Add reader routes and publication `/publish` and `/publish/post` actions. Add native help and publication-selection dialogs and menu items; only `Ctrl+,` receives a menu accelerator.

- [ ] **Step 4: Run focused unit and smoke checks**

Run: `node --test test/shortcuts.test.js test/editable-target.test.js test/publication-store.test.js && node scripts/smoke-shortcuts.cjs && npm run test:smoke`
Expected: all PASS.

### Task 4: Documentation and complete verification

**Files:**
- Modify: `README.md`, `package.json` verification script

- [ ] **Step 1: Document the shortcut table and one-time publication setup**

Explain editable-field suppression, the one-second `g` timeout, local origin-only storage, and the read-only focus check in the security section.

- [ ] **Step 2: Run the complete relevant verification**

Run: `npm test && npm run test:smoke && node scripts/smoke-shortcuts.cjs`
Expected: all PASS with no warnings or unhandled rejections.

- [ ] **Step 3: Review the final diff**

Inspect every changed file and use a fresh reviewer for behavior and security regressions. Run `npm run dist && npm run test:package` if the environment supports the sandboxed package smoke; otherwise report the exact blocker rather than claiming package verification.
