# Stackline Review Findings Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Correct the reviewed runtime and verification defects while preserving Stackline's sandbox and narrow trust boundaries.

**Architecture:** Keep policy decisions in small pure functions where practical, then wire them into the existing Electron views and smoke scripts. Add behavioral regressions for frame identity, popup POST data, HTTP status, process exits, and audit completion before changing implementation.

**Tech Stack:** Electron 45.6.1, Node.js 22, CommonJS, `node:test`, electron-builder.

**Spec:** `docs/superpowers/specs/2026-12-06-stackline-design.md`

## Global Constraints

- No private APIs, cookie access, telemetry, new runtime dependencies, or `--no-sandbox` workaround.
- Preserve the URL allowlist and deny-by-default permissions.
- Each production fix needs a focused test that failed first; all existing tests must pass afterward.
- Do not commit or push without an explicit user request.

## Review Focus

- Subframe redirect must remain embedded and must not call `shell.openExternal`.
- Allowed popup POST navigation must preserve body data; external POST must not silently become GET.
- HTTP error responses and abnormal child exits must fail smoke checks.
- Shutdown must remain bounded after startup markers arrive.
- Audit output alone must never make a null/signaled process successful.

---

### Task 1: Runtime navigation and recovery

**Files:**
- Modify: `src/main/window.js`
- Create: `src/main/navigation-policy.js`
- Test: `test/navigation-policy.test.js`

**Interfaces:**
- Produces: `shouldHandleExternalNavigation(isMainFrame) -> boolean`
- Produces: `popupNavigationOptions(details) -> { url, options, externalPostBlocked }`
- Produces: `isSuccessfulMainFrameResponse(statusCode) -> boolean`

- [ ] Write failing tests for subframe redirects, in-app popup POST data, external POST blocking, HTTP 2xx/3xx acceptance, and 4xx/5xx rejection.
- [ ] Run `node --test test/navigation-policy.test.js`; confirm failures for missing behavior.
- [ ] Implement pure policy helpers, wire `will-redirect` to main-frame identity, preserve allowed popup `postBody`, block external POST explicitly, and record main-frame response status before emitting success. Add toolbar crash recovery.
- [ ] Re-run focused tests and `npm test`; expect all green.

### Task 2: Smoke lifecycle and diagnostics

**Files:**
- Create: `scripts/smoke-lifecycle.cjs`
- Modify: `scripts/smoke.cjs`
- Test: `test/smoke-lifecycle.test.js`

**Interfaces:**
- Produces: `evaluateSmokeClose({ code, signal, sawMarkers, harnessRequestedTermination }) -> { ok, reason }`
- Produces: bounded shutdown escalation used by `smoke.cjs`.

- [ ] Write failing tests for abnormal exit after markers, missing markers, expected SIGTERM, unexpected exit code/signal, and premature-close diagnostics.
- [ ] Run `node --test test/smoke-lifecycle.test.js`; confirm expected failures.
- [ ] Implement close evaluation and a shutdown timer that escalates to SIGKILL, while always printing sanitized native diagnostics on failed startup.
- [ ] Re-run focused tests and the application smoke test; expect correct lifecycle behavior.

### Task 3: Fail-closed signature auditing

**Files:**
- Modify: `scripts/audit-signatures.cjs`
- Modify: `test/audit-signatures.test.js`

**Interfaces:**
- Consumes: `evaluateSignatureAudit(status, output, signal?) -> { ok, usedKnownException }`.

- [ ] Add failing tests for `status=null`, `status=1` with incomplete output, and explicit signal termination.
- [ ] Run `node --test test/audit-signatures.test.js`; confirm fail-open behavior.
- [ ] Reject null status and any signal before evaluating output, and pass `result.signal` from the caller.
- [ ] Re-run focused tests and `npm run test:signatures`; expect success only for the real completed audit.

### Task 4: Reproducible local setup and final verification

**Files:**
- Modify: `README.md`, `CONTRIBUTING.md`, `scripts/smoke-profile.cjs` only if setup evidence requires a code change
- Test: focused policy/lifecycle suites and full `npm run verify`

**Interfaces:**
- Documents exact sandbox prerequisites for affected hosts without hiding them in CI.

- [ ] Reproduce the development `SIGTRAP` and compare with a root-owned 4755 helper or document the user-approved equivalent.
- [ ] Update local setup instructions to make the sandbox prerequisite explicit; do not silently change host ownership.
- [ ] Run unit, application smoke, package, installed-package, signature, and dependency-audit checks where the environment permits.
- [ ] Review the complete diff and obtain an independent correctness/security review, addressing any critical or important findings.
