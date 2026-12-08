# Stackline Logo Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-development (recommended) or executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the black application icon with a visible orange Stackline tile and prevent stale blank PNG assets.

**Architecture:** Keep the existing shared `assets/icon.png` consumers unchanged. Update the SVG source, add a reproducible ImageMagick conversion command, and verify the actual PNG pixels rather than checking source strings.

**Tech Stack:** SVG, PNG32, Node.js `node:test`, ImageMagick `convert`, Electron packaging.

**Spec:** `docs/superpowers/specs/2026-12-07-stackline-logo-design.md`

## Global Constraints

- Orange rounded tile, three ivory stacked lines, middle line shorter, no letters.
- No new npm dependencies or application behavior changes.
- Preserve the existing icon paths used by Electron and electron-builder.
- Regenerate the committed PNG deterministically with `npm run assets:icon`.

## Review Focus

- Small dock/tray rendering: sample line and background pixels and inspect the resulting asset.
- Transparent corners: assert the corner alpha is zero rather than opaque black.
- Shorter middle line: assert its right-side sample remains orange.
- Stale generation: the current PNG fails the new pixel assertions before regeneration.
- Package propagation: artifact tests and packaged startup use the regenerated shared PNG.

---

### Task 1: Render and verify the Stackline mark

**Files:**
- Modify: `assets/icon.svg`
- Regenerate: `assets/icon.png`
- Create: `scripts/generate-icon.cjs`
- Create: `test/icon.test.js`
- Modify: `package.json`

**Interfaces:**
- Consumes: the existing `assets/icon.svg` source and `assets/icon.png` consumers.
- Produces: `npm run assets:icon`, which deterministically writes the PNG32 asset from the SVG.

- [ ] **Step 1: Write the failing pixel regression**

Create `test/icon.test.js` with a small reader for unfiltered RGBA PNG32 files. Assert 512×512 dimensions, transparent `(0, 0)`, orange `(40, 40)`, ivory `(150, 156)`, orange `(360, 256)`, and ivory `(360, 356)` using `#e95520` and `#f4f1ed`.

- [ ] **Step 2: Run the regression against the current PNG**

Run: `node --test test/icon.test.js`
Expected: FAIL because the current PNG has only the charcoal background.

- [ ] **Step 3: Implement the orange SVG and deterministic conversion**

Change the SVG background to `#e95520` and all three strokes to `#f4f1ed`. Add `scripts/generate-icon.cjs`, which writes the SVG and uses the same geometry with explicit ImageMagick drawing primitives to produce `PNG32:assets/icon.png`, avoiding SVG delegate differences. Add `assets:icon` to `package.json`.

- [ ] **Step 4: Regenerate and verify**

Run: `npm run assets:icon && node --test test/icon.test.js && npm test`
Expected: the pixel regression and full unit suite pass.

- [ ] **Step 5: Commit**

```bash
git add assets/icon.svg assets/icon.png scripts/generate-icon.cjs test/icon.test.js package.json docs/superpowers/specs/2026-12-07-stackline-logo-design.md docs/superpowers/plans/2026-12-07-stackline-logo.md
git commit -m "Add visible Stackline application icon"
```

### Task 2: Verify the shipped icon

**Files:**
- Inspect: `assets/icon.png`
- Verify: existing package and container test scripts.

**Interfaces:**
- Consumes: the regenerated `assets/icon.png` from Task 1.
- Produces: verified v0.1.1 package artifacts containing the visible icon.

- [ ] **Step 1: Inspect the actual icon**

Open `assets/icon.png` and confirm the orange tile and three ivory lines are visible, with the middle line shorter.

- [ ] **Step 2: Build and verify packages**

Run: `npm run dist && npm run test:artifacts && npm run test:container:packaged && npm run test:installed`
Expected: all artifact, packaged startup, and installed-package checks pass.

- [ ] **Step 3: Review and hand off**

Review the final diff and commit any documentation-only adjustments separately. Push `add-stackline-logo`, open a PR against `main`, and merge only after its CI passes. Do not publish another release unless the user asks for one.
