# Tag-Driven Releases Implementation Plan

**Goal:** Build and publish verified release artifacts from a stable version tag without version-bump PRs or manual uploads.

**Architecture:** Add a `workflow_call` input to the existing CI workflow. A tag-only release workflow passes the tag, CI validates and applies it in its workspace, then a separate `contents: write` job downloads the verified artifact bundle, checks SHA256SUMS, and creates or updates the GitHub release.

**Tech Stack:** GitHub Actions reusable workflows, Node.js `node:test`, npm version management, GitHub CLI, SHA-256.

**Spec:** `docs/superpowers/specs/2026-12-08-tag-releases-design.md`

## Constraints

- Stable `vX.Y.Z` tags only; no leading zeroes or prerelease suffixes.
- No version-bump commits back to `main` and no new dependencies.
- Normal push/PR CI behavior stays unchanged.
- Only the publish job receives `contents: write`.

## Task: Implement tag-driven release automation

**Files:**
- Create: `scripts/release-version.cjs`
- Create: `test/release-version.test.js`
- Modify: `.github/workflows/ci.yml`
- Create: `.github/workflows/release.yml`
- Modify: `CONTRIBUTING.md`

- [ ] Write `releaseVersionFromTag(tag)` tests for valid stable tags and malformed, leading-zero, and prerelease inputs. Run them and watch them fail before implementation.
- [ ] Implement the pure parser and a CLI that runs `npm version <version> --no-git-tag-version` only after validation. Run the focused and full unit suites.
- [ ] Add optional `release_tag` to `workflow_call` and apply it before dependency installation. Normal CI receives no tag and is unchanged.
- [ ] Add `release.yml` for stable tags: reusable CI, artifact download by the verified job's immutable artifact ID with the pinned v4.3.0 action SHA, exact tag-versioned filename and checksum verification, and a `contents: write` publish job using `gh release create --generate-notes`. Use a broad `v*.*.*` trigger with the parser as the strict second gate. On rerun, upload the same verified assets with `--clobber` without replacing the release body.
- [ ] Document tag-based releases in `CONTRIBUTING.md`.
- [ ] Parse both YAML files, run the full unit and artifact suites, inspect the final diff, and request an independent workflow/security review before opening the PR.
